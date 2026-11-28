use super::{Entry, EntryKind};
use std::cell::RefCell;
use std::ffi::{c_void, OsString};
use std::io;
use std::mem::{offset_of, size_of};
use std::os::windows::ffi::{OsStrExt, OsStringExt};
use std::os::windows::io::{FromRawHandle, OwnedHandle};
use std::path::Path;
use std::ptr;

type Handle = *mut c_void;

const INVALID_HANDLE_VALUE: Handle = -1_isize as Handle;
const FILE_LIST_DIRECTORY: u32 = 0x0001;
const FILE_READ_ATTRIBUTES: u32 = 0x0080;
const FILE_SHARE_READ: u32 = 0x0000_0001;
const FILE_SHARE_WRITE: u32 = 0x0000_0002;
const FILE_SHARE_DELETE: u32 = 0x0000_0004;
const OPEN_EXISTING: u32 = 3;
const FILE_FLAG_BACKUP_SEMANTICS: u32 = 0x0200_0000;
const FILE_ATTRIBUTE_DIRECTORY: u32 = 0x0000_0010;
const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x0000_0400;
const FILE_ID_BOTH_DIRECTORY_INFO: i32 = 10;
const FILE_STANDARD_INFO: i32 = 1;
const ERROR_NO_MORE_FILES: i32 = 18;
const DIRECTORY_BUFFER_SIZE: usize = 256 * 1024;
const WINDOWS_TO_UNIX_MILLIS: i64 = 11_644_473_600_000;

thread_local! {
    // u64 backing guarantees the alignment required by Windows directory
    // information structures while still exposing a byte-sized capacity.
    static DIRECTORY_BUFFER: RefCell<Vec<u64>> =
        RefCell::new(vec![0_u64; DIRECTORY_BUFFER_SIZE / size_of::<u64>()]);
}

#[repr(C)]
struct FileTime {
    low: u32,
    high: u32,
}

#[repr(C)]
struct ByHandleFileInformation {
    attributes: u32,
    creation_time: FileTime,
    last_access_time: FileTime,
    last_write_time: FileTime,
    volume_serial_number: u32,
    file_size_high: u32,
    file_size_low: u32,
    number_of_links: u32,
    file_index_high: u32,
    file_index_low: u32,
}

#[repr(C)]
struct FileIdBothDirectoryInfo {
    next_entry_offset: u32,
    file_index: u32,
    creation_time: i64,
    last_access_time: i64,
    last_write_time: i64,
    change_time: i64,
    end_of_file: i64,
    allocation_size: i64,
    file_attributes: u32,
    file_name_length: u32,
    ea_size: u32,
    short_name_length: i8,
    short_name: [u16; 12],
    file_id: i64,
    file_name: [u16; 1],
}

#[repr(C)]
struct FileStandardInfo {
    allocation_size: i64,
    end_of_file: i64,
    number_of_links: u32,
    delete_pending: u8,
    directory: u8,
}

#[link(name = "kernel32")]
unsafe extern "system" {
    fn CreateFileW(
        file_name: *const u16,
        desired_access: u32,
        share_mode: u32,
        security_attributes: *const c_void,
        creation_disposition: u32,
        flags_and_attributes: u32,
        template_file: Handle,
    ) -> Handle;
    fn CloseHandle(object: Handle) -> i32;
    fn GetFileInformationByHandle(file: Handle, information: *mut ByHandleFileInformation) -> i32;
    fn GetFileInformationByHandleEx(
        file: Handle,
        information_class: i32,
        information: *mut c_void,
        buffer_size: u32,
    ) -> i32;
}

pub(super) struct DirectoryHandle {
    handle: OwnedHandle,
    device: u64,
    file_id: u64,
    link_count: u64,
}

impl DirectoryHandle {
    pub(super) fn open(path: &Path) -> io::Result<Self> {
        let encoded: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();
        // SAFETY: FFI arguments reference valid memory for the duration of the call, and the OS result is checked before dependent state is used.
        let raw = unsafe {
            CreateFileW(
                encoded.as_ptr(),
                FILE_LIST_DIRECTORY,
                FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
                ptr::null(),
                OPEN_EXISTING,
                FILE_FLAG_BACKUP_SEMANTICS,
                ptr::null_mut(),
            )
        };
        if raw == INVALID_HANDLE_VALUE {
            return Err(io::Error::last_os_error());
        }
        let mut information = std::mem::MaybeUninit::<ByHandleFileInformation>::zeroed();
        // SAFETY: FFI arguments reference valid memory for the duration of the call, and the OS result is checked before dependent state is used.
        if unsafe { GetFileInformationByHandle(raw, information.as_mut_ptr()) } == 0 {
            unsafe { CloseHandle(raw) };
            return Err(io::Error::last_os_error());
        }
        // SAFETY: The preceding system call succeeded and initialized this output structure.
        let information = unsafe { information.assume_init() };
        Ok(Self {
            handle: unsafe { OwnedHandle::from_raw_handle(raw) },
            device: information.volume_serial_number as u64,
            file_id: ((information.file_index_high as u64) << 32)
                | information.file_index_low as u64,
            link_count: information.number_of_links as u64,
        })
    }

    pub(super) fn read_entries(&self) -> io::Result<Vec<Entry>> {
        DIRECTORY_BUFFER.with(|buffer| {
            let mut buffer = buffer.borrow_mut();
            read_entries_into(
                self,
                buffer.as_mut_ptr().cast(),
                buffer.len() * size_of::<u64>(),
            )
        })
    }

    pub(super) fn enrich_root(&self, entry: &mut Entry) {
        entry.device = self.device;
        entry.file_id = self.file_id;
        entry.link_count = self.link_count;
    }
}

pub(super) fn entry_from_path(
    path: &Path,
    name: OsString,
    metadata: &std::fs::Metadata,
) -> io::Result<Entry> {
    let encoded: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();
    // SAFETY: FFI arguments reference valid memory for the duration of the call, and the OS result is checked before dependent state is used.
    let raw = unsafe {
        CreateFileW(
            encoded.as_ptr(),
            FILE_READ_ATTRIBUTES,
            FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
            ptr::null(),
            OPEN_EXISTING,
            FILE_FLAG_BACKUP_SEMANTICS,
            ptr::null_mut(),
        )
    };
    if raw == INVALID_HANDLE_VALUE {
        return Err(io::Error::last_os_error());
    }
    // SAFETY: The handle was returned by a successful open call and ownership transfers to OwnedHandle exactly once.
    let handle = unsafe { OwnedHandle::from_raw_handle(raw) };
    let mut identity = std::mem::MaybeUninit::<ByHandleFileInformation>::zeroed();
    if unsafe { GetFileInformationByHandle(handle.as_raw_handle(), identity.as_mut_ptr()) } == 0 {
        return Err(io::Error::last_os_error());
    }
    // SAFETY: The preceding system call succeeded and initialized this output structure.
    let identity = unsafe { identity.assume_init() };
    let mut standard = std::mem::MaybeUninit::<FileStandardInfo>::zeroed();
    if unsafe {
        GetFileInformationByHandleEx(
            handle.as_raw_handle(),
            FILE_STANDARD_INFO,
            standard.as_mut_ptr().cast(),
            size_of::<FileStandardInfo>() as u32,
        )
    } == 0
    {
        return Err(io::Error::last_os_error());
    }
    // SAFETY: The preceding system call succeeded and initialized this output structure.
    let standard = unsafe { standard.assume_init() };
    let modified =
        ((identity.last_write_time.high as i64) << 32) | identity.last_write_time.low as i64;
    Ok(Entry {
        name,
        kind: super::metadata_kind(metadata),
        logical_size: standard.end_of_file.max(0) as u64,
        allocated_size: standard.allocation_size.max(0) as u64,
        modified_at: windows_millis(modified),
        device: identity.volume_serial_number as u64,
        file_id: ((identity.file_index_high as u64) << 32) | identity.file_index_low as u64,
        link_count: standard.number_of_links as u64,
        clone_evidence: super::metadata_clone_evidence(),
    })
}

fn read_entries_into(
    directory: &DirectoryHandle,
    buffer: *mut u8,
    length: usize,
) -> io::Result<Vec<Entry>> {
    let mut entries = Vec::new();
    loop {
        // SAFETY: FFI arguments reference valid memory for the duration of the call, and the OS result is checked before dependent state is used.
        let result = unsafe {
            GetFileInformationByHandleEx(
                directory.handle.as_raw_handle(),
                FILE_ID_BOTH_DIRECTORY_INFO,
                buffer.cast(),
                length as u32,
            )
        };
        if result == 0 {
            let error = io::Error::last_os_error();
            if error.raw_os_error() == Some(ERROR_NO_MORE_FILES) {
                return Ok(entries);
            }
            return Err(error);
        }

        let mut offset = 0_usize;
        loop {
            let entry = parse_entry(
                directory.device,
                // SAFETY: Bounds are validated against the bytes returned by the OS before this potentially unaligned pointer is read.
                unsafe { buffer.add(offset) },
                length - offset,
            )?;
            // SAFETY: Bounds are validated against the bytes returned by the OS before this potentially unaligned pointer is read.
            let next = unsafe { ptr::read_unaligned(buffer.add(offset).cast::<u32>()) } as usize;
            if entry.name != "." && entry.name != ".." {
                entries.push(entry);
            }
            if next == 0 {
                break;
            }
            if next < offset_of!(FileIdBothDirectoryInfo, file_name)
                || offset.saturating_add(next) >= length
            {
                return Err(io::Error::new(
                    io::ErrorKind::InvalidData,
                    "invalid Windows directory entry length",
                ));
            }
            offset += next;
        }
    }
}

fn parse_entry(device: u64, start: *const u8, available: usize) -> io::Result<Entry> {
    const NAME_OFFSET: usize = offset_of!(FileIdBothDirectoryInfo, file_name);
    if available < NAME_OFFSET {
        return Err(io::Error::new(
            io::ErrorKind::UnexpectedEof,
            "truncated Windows directory entry",
        ));
    }
    // SAFETY: FFI arguments reference valid memory for the duration of the call, and the OS result is checked before dependent state is used.
    let name_bytes = unsafe {
        ptr::read_unaligned(
            start
                .add(offset_of!(FileIdBothDirectoryInfo, file_name_length))
                .cast::<u32>(),
        )
    } as usize;
    if name_bytes & 1 != 0 || NAME_OFFSET.saturating_add(name_bytes) > available {
        return Err(io::Error::new(
            io::ErrorKind::InvalidData,
            "invalid Windows filename length",
        ));
    }
    let name = OsString::from_wide(
        &(0..name_bytes / 2)
            // SAFETY: FFI arguments reference valid memory for the duration of the call, and the OS result is checked before dependent state is used.
            .map(|index| unsafe {
                ptr::read_unaligned(start.add(NAME_OFFSET + index * 2).cast::<u16>())
            })
            .collect::<Vec<_>>(),
    );
    // SAFETY: FFI arguments reference valid memory for the duration of the call, and the OS result is checked before dependent state is used.
    let attributes = unsafe {
        ptr::read_unaligned(
            start
                .add(offset_of!(FileIdBothDirectoryInfo, file_attributes))
                .cast::<u32>(),
        )
    };
    let kind = if attributes & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
        EntryKind::Symlink
    } else if attributes & FILE_ATTRIBUTE_DIRECTORY != 0 {
        EntryKind::Directory
    } else {
        EntryKind::File
    };
    // SAFETY: FFI arguments reference valid memory for the duration of the call, and the OS result is checked before dependent state is used.
    let logical_size = unsafe {
        ptr::read_unaligned(
            start
                .add(offset_of!(FileIdBothDirectoryInfo, end_of_file))
                .cast::<i64>(),
        )
    }
    .max(0) as u64;
    // SAFETY: FFI arguments reference valid memory for the duration of the call, and the OS result is checked before dependent state is used.
    let allocated_size = unsafe {
        ptr::read_unaligned(
            start
                .add(offset_of!(FileIdBothDirectoryInfo, allocation_size))
                .cast::<i64>(),
        )
    }
    .max(0) as u64;
    // SAFETY: FFI arguments reference valid memory for the duration of the call, and the OS result is checked before dependent state is used.
    let modified = unsafe {
        ptr::read_unaligned(
            start
                .add(offset_of!(FileIdBothDirectoryInfo, last_write_time))
                .cast::<i64>(),
        )
    };
    // SAFETY: FFI arguments reference valid memory for the duration of the call, and the OS result is checked before dependent state is used.
    let file_id = unsafe {
        ptr::read_unaligned(
            start
                .add(offset_of!(FileIdBothDirectoryInfo, file_id))
                .cast::<i64>(),
        )
    } as u64;
    Ok(Entry {
        name,
        kind,
        logical_size,
        allocated_size,
        modified_at: windows_millis(modified),
        device,
        file_id,
        // FILE_ID_BOTH_DIR_INFO omits the hard-link count. Zero means
        // unknown: the scanner deduplicates repeated IDs without marking
        // every first sighting as a hard link.
        link_count: 0,
        clone_evidence: super::metadata_clone_evidence(),
    })
}

fn windows_millis(value: i64) -> Option<u64> {
    if value <= 0 {
        return None;
    }
    value
        .checked_div(10_000)?
        .checked_sub(WINDOWS_TO_UNIX_MILLIS)?
        .try_into()
        .ok()
}

trait OwnedHandleRaw {
    fn as_raw_handle(&self) -> Handle;
}

impl OwnedHandleRaw for OwnedHandle {
    fn as_raw_handle(&self) -> Handle {
        use std::os::windows::io::AsRawHandle;
        AsRawHandle::as_raw_handle(self)
    }
}
