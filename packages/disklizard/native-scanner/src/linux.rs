use super::{DirectoryRead, Entry, EntryKind};
use std::cell::RefCell;
use std::ffi::{CString, OsStr, OsString};
use std::fs::File;
use std::io;
use std::mem::MaybeUninit;
use std::os::fd::{AsRawFd, FromRawFd};
use std::os::unix::ffi::{OsStrExt, OsStringExt};
use std::path::Path;
use std::ptr;

const DIRECTORY_BUFFER_SIZE: usize = 256 * 1024;
const DIRENT_HEADER_SIZE: usize = 19;

thread_local! {
    static DIRECTORY_BUFFER: RefCell<Vec<u8>> = RefCell::new(vec![0_u8; DIRECTORY_BUFFER_SIZE]);
}

pub(super) fn open_child(directory: &File, name: &OsStr) -> io::Result<File> {
    let name = CString::new(name.as_bytes())
        .map_err(|_| io::Error::new(io::ErrorKind::InvalidInput, "NUL in filename"))?;
    // SAFETY: FFI arguments reference valid memory for the duration of the call, and the OS result is checked before dependent state is used.
    let descriptor = unsafe {
        libc::openat(
            directory.as_raw_fd(),
            name.as_ptr(),
            libc::O_RDONLY | libc::O_DIRECTORY | libc::O_CLOEXEC | libc::O_NOFOLLOW,
        )
    };
    if descriptor < 0 {
        return Err(io::Error::last_os_error());
    }
    // SAFETY: The descriptor was returned by a successful open call and ownership transfers to File exactly once.
    Ok(unsafe { File::from_raw_fd(descriptor) })
}

pub(super) fn read_entries(directory: &File, path: &Path) -> io::Result<DirectoryRead> {
    DIRECTORY_BUFFER
        .with(|buffer| read_entries_into(directory.as_raw_fd(), path, &mut buffer.borrow_mut()))
}

fn read_entries_into(
    descriptor: libc::c_int,
    path: &Path,
    buffer: &mut [u8],
) -> io::Result<DirectoryRead> {
    let mut read = DirectoryRead::default();
    loop {
        // SAFETY: FFI arguments reference valid memory for the duration of the call, and the OS result is checked before dependent state is used.
        let bytes = unsafe {
            libc::syscall(
                libc::SYS_getdents64,
                descriptor,
                buffer.as_mut_ptr().cast::<libc::c_void>(),
                buffer.len(),
            )
        };
        if bytes < 0 {
            return Err(io::Error::last_os_error());
        }
        if bytes == 0 {
            return Ok(read);
        }

        let mut offset = 0_usize;
        while offset < bytes as usize {
            if offset.saturating_add(DIRENT_HEADER_SIZE) > bytes as usize {
                return Err(io::Error::new(
                    io::ErrorKind::InvalidData,
                    "truncated getdents64 entry",
                ));
            }
            // SAFETY: FFI arguments reference valid memory for the duration of the call, and the OS result is checked before dependent state is used.
            let record_length = unsafe {
                ptr::read_unaligned(buffer.as_ptr().add(offset + 16).cast::<u16>()) as usize
            };
            if record_length < DIRENT_HEADER_SIZE
                || offset.saturating_add(record_length) > bytes as usize
            {
                return Err(io::Error::new(
                    io::ErrorKind::InvalidData,
                    "invalid getdents64 entry length",
                ));
            }
            let name_bytes = &buffer[offset + DIRENT_HEADER_SIZE..offset + record_length];
            let name_length = name_bytes
                .iter()
                .position(|byte| *byte == 0)
                .unwrap_or(name_bytes.len());
            let name = &name_bytes[..name_length];
            offset += record_length;
            if name == b"." || name == b".." || name.is_empty() {
                continue;
            }
            let name = OsString::from_vec(name.to_vec());
            // One child whose stat failed must not erase its readable
            // siblings: report it and keep measuring the rest.
            match stat_entry(descriptor, &name) {
                Ok(entry) => read.entries.push(entry),
                Err(_) => read.unreadable_children.push(path.join(&name)),
            }
        }
    }
}

fn stat_entry(descriptor: libc::c_int, name: &OsStr) -> io::Result<Entry> {
    let encoded = CString::new(name.as_bytes())
        .map_err(|_| io::Error::new(io::ErrorKind::InvalidInput, "NUL in filename"))?;
    let mut value = MaybeUninit::<libc::statx>::zeroed();
    // SAFETY: FFI arguments reference valid memory for the duration of the call, and the OS result is checked before dependent state is used.
    let result = unsafe {
        libc::statx(
            descriptor,
            encoded.as_ptr(),
            libc::AT_SYMLINK_NOFOLLOW | libc::AT_NO_AUTOMOUNT,
            libc::STATX_TYPE
                | libc::STATX_MODE
                | libc::STATX_NLINK
                | libc::STATX_INO
                | libc::STATX_SIZE
                | libc::STATX_BLOCKS
                | libc::STATX_MTIME,
            value.as_mut_ptr(),
        )
    };
    if result < 0 {
        return stat_entry_fallback(descriptor, name, &encoded);
    }
    // SAFETY: The preceding system call succeeded and initialized this output structure.
    let value = unsafe { value.assume_init() };
    let kind = mode_kind(value.stx_mode as libc::mode_t);
    let modified_at = timestamp_millis(value.stx_mtime.tv_sec, value.stx_mtime.tv_nsec as i64);
    Ok(Entry {
        name: name.to_os_string(),
        kind,
        logical_size: value.stx_size,
        allocated_size: value.stx_blocks.saturating_mul(512),
        modified_at,
        device: device_id(value.stx_dev_major, value.stx_dev_minor),
        file_id: value.stx_ino,
        link_count: value.stx_nlink as u64,
        clone_evidence: super::metadata_clone_evidence(),
    })
}

fn stat_entry_fallback(
    descriptor: libc::c_int,
    name: &OsStr,
    encoded: &CString,
) -> io::Result<Entry> {
    let mut value = MaybeUninit::<libc::stat>::zeroed();
    // SAFETY: FFI arguments reference valid memory for the duration of the call, and the OS result is checked before dependent state is used.
    let result = unsafe {
        libc::fstatat(
            descriptor,
            encoded.as_ptr(),
            value.as_mut_ptr(),
            libc::AT_SYMLINK_NOFOLLOW,
        )
    };
    if result < 0 {
        return Err(io::Error::last_os_error());
    }
    // SAFETY: The preceding system call succeeded and initialized this output structure.
    let value = unsafe { value.assume_init() };
    Ok(Entry {
        name: name.to_os_string(),
        kind: mode_kind(value.st_mode),
        logical_size: value.st_size.max(0) as u64,
        allocated_size: value.st_blocks.max(0) as u64 * 512,
        modified_at: timestamp_millis(value.st_mtime, value.st_mtime_nsec),
        device: value.st_dev,
        file_id: value.st_ino,
        link_count: value.st_nlink,
        clone_evidence: super::metadata_clone_evidence(),
    })
}

fn mode_kind(mode: libc::mode_t) -> EntryKind {
    match mode & libc::S_IFMT {
        libc::S_IFREG => EntryKind::File,
        libc::S_IFDIR => EntryKind::Directory,
        libc::S_IFLNK => EntryKind::Symlink,
        _ => EntryKind::Other,
    }
}

fn device_id(major: u32, minor: u32) -> u64 {
    // Match Linux dev_t/MetadataExt::dev encoding so root-device checks
    // compare statx results with the root's fstat metadata correctly.
    let major = major as u64;
    let minor = minor as u64;
    ((major & 0x0fff) << 8)
        | (minor & 0x00ff)
        | ((major & !0x0fff) << 32)
        | ((minor & !0x00ff) << 12)
}

fn timestamp_millis(seconds: i64, nanoseconds: i64) -> Option<u64> {
    if seconds < 0 || nanoseconds < 0 {
        return None;
    }
    Some(
        (seconds as u64)
            .saturating_mul(1000)
            .saturating_add(nanoseconds as u64 / 1_000_000),
    )
}
