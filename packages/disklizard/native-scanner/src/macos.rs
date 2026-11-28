use super::{clone_evidence_from_attributes, Entry, EntryKind};
use libc::{c_int, c_void, size_t};
use std::cell::RefCell;
use std::ffi::{CString, OsStr, OsString};
use std::fs::File;
use std::io;
use std::os::fd::{AsRawFd, FromRawFd};
use std::os::unix::ffi::{OsStrExt, OsStringExt};
use std::ptr;

const ATTR_BIT_MAP_COUNT: u16 = 5;
const ATTR_CMN_NAME: u32 = 0x0000_0001;
const ATTR_CMN_DEVID: u32 = 0x0000_0002;
const ATTR_CMN_OBJTYPE: u32 = 0x0000_0008;
const ATTR_CMN_MODTIME: u32 = 0x0000_0400;
const ATTR_CMN_FILEID: u32 = 0x0200_0000;
const ATTR_CMN_RETURNED_ATTRS: u32 = 0x8000_0000;
const ATTR_DIR_ALLOCSIZE: u32 = 0x0000_0008;
const ATTR_FILE_LINKCOUNT: u32 = 0x0000_0001;
const ATTR_FILE_ALLOCSIZE: u32 = 0x0000_0004;
const ATTR_FILE_DATALENGTH: u32 = 0x0000_0200;
const FSOPT_PACK_INVAL_ATTRS: u64 = 0x0000_0008;
const FSOPT_ATTR_CMN_EXTENDED: u64 = 0x0000_0020;
const VREG: u32 = 1;
const VDIR: u32 = 2;
const VLNK: u32 = 5;
const ATTRIBUTE_BUFFER_SIZE: usize = 256 * 1024;

thread_local! {
    // getattrlistbulk only borrows this while parsing one directory. Rayon
    // workers can therefore reuse their buffer across thousands of folders
    // instead of repeatedly allocating and zeroing 256 KB.
    static ATTRIBUTE_BUFFER: RefCell<Vec<u8>> = RefCell::new(vec![0_u8; ATTRIBUTE_BUFFER_SIZE]);
}

#[repr(C)]
struct AttrList {
    bitmapcount: u16,
    reserved: u16,
    commonattr: u32,
    volattr: u32,
    dirattr: u32,
    fileattr: u32,
    forkattr: u32,
}

#[repr(C)]
#[derive(Clone, Copy)]
struct AttributeSet {
    commonattr: u32,
    volattr: u32,
    dirattr: u32,
    fileattr: u32,
    forkattr: u32,
}

#[repr(C)]
#[derive(Clone, Copy)]
struct AttrReference {
    dataoffset: i32,
    length: u32,
}

enum BulkReadError {
    /// No directory batch was returned, so retrying with a smaller
    /// attribute request cannot omit entries.
    BeforeFirstBatch(io::Error),
    /// Retrying after a batch would continue from an advanced directory
    /// cursor and silently lose entries, so preserve the real error.
    AfterFirstBatch(io::Error),
}

impl BulkReadError {
    fn into_io(self) -> io::Error {
        match self {
            Self::BeforeFirstBatch(error) | Self::AfterFirstBatch(error) => error,
        }
    }
}

unsafe extern "C" {
    fn getattrlistbulk(
        dirfd: c_int,
        attrlist: *mut AttrList,
        attrbuf: *mut c_void,
        attrbufsize: size_t,
        options: u64,
    ) -> c_int;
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

pub(super) fn read_entries(directory: &File) -> io::Result<Vec<Entry>> {
    let mut extended_attributes = entry_attributes(true);
    ATTRIBUTE_BUFFER.with(|buffer| {
        let mut buffer = buffer.borrow_mut();
        match read_entries_into(directory, &mut extended_attributes, &mut buffer, true) {
            Ok(entries) => Ok(entries),
            // Some non-APFS filesystems reject extended common attrs
            // outright. Retry only before consuming any directory batch,
            // then scan normally with clone evidence unavailable.
            Err(BulkReadError::BeforeFirstBatch(_)) => {
                // Reset the directory cursor defensively: a failed first
                // bulk request should not advance it, but resetting makes
                // the fallback safe even on an implementation that does.
                // SAFETY: FFI arguments reference valid memory for the duration of the call, and the OS result is checked before dependent state is used.
                let _ = unsafe { libc::lseek(directory.as_raw_fd(), 0, libc::SEEK_SET) };
                let mut basic_attributes = entry_attributes(false);
                read_entries_into(directory, &mut basic_attributes, &mut buffer, false)
                    .map_err(BulkReadError::into_io)
            }
            Err(error) => Err(error.into_io()),
        }
    })
}

fn entry_attributes(include_clone_attributes: bool) -> AttrList {
    AttrList {
        bitmapcount: ATTR_BIT_MAP_COUNT,
        reserved: 0,
        commonattr: ATTR_CMN_RETURNED_ATTRS
            | ATTR_CMN_NAME
            | ATTR_CMN_DEVID
            | ATTR_CMN_OBJTYPE
            | ATTR_CMN_MODTIME
            | ATTR_CMN_FILEID,
        volattr: 0,
        dirattr: 0,
        fileattr: ATTR_FILE_LINKCOUNT | ATTR_FILE_ALLOCSIZE | ATTR_FILE_DATALENGTH,
        // Extended common attrs are requested through `forkattr` when
        // FSOPT_ATTR_CMN_EXTENDED is set. They are the supported APFS
        // clone evidence API; file lengths alone cannot identify clones.
        forkattr: if include_clone_attributes {
            super::ATTR_CMNEXT_CLONE_ID
                | super::ATTR_CMNEXT_EXT_FLAGS
                | super::ATTR_CMNEXT_CLONE_REFCNT
        } else {
            0
        },
    }
}

fn read_entries_into(
    directory: &File,
    attributes: &mut AttrList,
    buffer: &mut [u8],
    include_clone_attributes: bool,
) -> Result<Vec<Entry>, BulkReadError> {
    let mut entries = Vec::new();
    let mut saw_batch = false;

    loop {
        // SAFETY: FFI arguments reference valid memory for the duration of the call, and the OS result is checked before dependent state is used.
        let count = unsafe {
            getattrlistbulk(
                directory.as_raw_fd(),
                attributes,
                buffer.as_mut_ptr().cast(),
                buffer.len(),
                FSOPT_PACK_INVAL_ATTRS
                    | if include_clone_attributes {
                        FSOPT_ATTR_CMN_EXTENDED
                    } else {
                        0
                    },
            )
        };
        if count < 0 {
            let error = io::Error::last_os_error();
            return Err(if saw_batch {
                BulkReadError::AfterFirstBatch(error)
            } else {
                BulkReadError::BeforeFirstBatch(error)
            });
        }
        if count == 0 {
            return Ok(entries);
        }
        saw_batch = true;

        let mut offset = 0_usize;
        for _ in 0..count {
            let entry = parse_entry(buffer, offset, include_clone_attributes)
                .map_err(BulkReadError::AfterFirstBatch)?;
            let length =
                read::<u32>(buffer, offset).map_err(BulkReadError::AfterFirstBatch)? as usize;
            if length < 4 || offset.saturating_add(length) > buffer.len() {
                return Err(BulkReadError::AfterFirstBatch(io::Error::new(
                    io::ErrorKind::InvalidData,
                    "invalid bulk entry length",
                )));
            }
            offset += length;
            if entry.name.as_bytes() != b"." && entry.name.as_bytes() != b".." {
                entries.push(entry);
            }
        }
    }
}

fn parse_entry(buffer: &[u8], start: usize, include_clone_attributes: bool) -> io::Result<Entry> {
    let mut cursor = start + 4;
    let returned = take::<AttributeSet>(buffer, &mut cursor)?;
    let name_reference_start = cursor;
    let name_reference = take::<AttrReference>(buffer, &mut cursor)?;
    let device = take::<i32>(buffer, &mut cursor)? as u32 as u64;
    let object_type = take::<u32>(buffer, &mut cursor)?;
    let seconds = take::<i64>(buffer, &mut cursor)?;
    let nanoseconds = take::<i64>(buffer, &mut cursor)?;
    let file_id = take::<u64>(buffer, &mut cursor)?;
    if (returned.dirattr & ATTR_DIR_ALLOCSIZE) != 0 {
        let _ = take::<i64>(buffer, &mut cursor)?;
    }
    // FSOPT_PACK_INVAL_ATTRS keeps every requested scalar in order, even
    // when an attribute does not apply to this entry. Read that stable
    // layout first, then use the returned set to decide whether a value is
    // meaningful. The optional clone scalars exist only in the extended
    // request; the basic fallback intentionally does not consume them.
    let raw_link_count = take::<u32>(buffer, &mut cursor)? as u64;
    let raw_file_allocated_size = take::<i64>(buffer, &mut cursor)?;
    let raw_file_length = take::<i64>(buffer, &mut cursor)?;
    let link_count = if (returned.fileattr & ATTR_FILE_LINKCOUNT) != 0 {
        raw_link_count
    } else {
        1
    };
    let (file_allocated_size, file_length) =
        decoded_file_sizes(returned.fileattr, raw_file_allocated_size, raw_file_length);
    let clone_evidence = if include_clone_attributes {
        let raw_clone_id = take::<u64>(buffer, &mut cursor)?;
        let raw_extended_flags = take::<u64>(buffer, &mut cursor)?;
        let raw_full_clone_count = take::<u32>(buffer, &mut cursor)?;
        clone_evidence_from_attributes(
            returned.forkattr,
            raw_clone_id,
            raw_extended_flags,
            raw_full_clone_count,
        )
    } else {
        clone_evidence_from_attributes(0, 0, 0, 0)
    };

    let name_start = name_reference_start
        .checked_add_signed(name_reference.dataoffset as isize)
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "invalid name offset"))?;
    let name_end = name_start
        .checked_add(name_reference.length as usize)
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "invalid name length"))?;
    let mut name = buffer
        .get(name_start..name_end)
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "name outside bulk buffer"))?
        .to_vec();
    if name.last() == Some(&0) {
        name.pop();
    }
    let kind = match object_type {
        VREG => EntryKind::File,
        VDIR => EntryKind::Directory,
        VLNK => EntryKind::Symlink,
        _ => EntryKind::Other,
    };
    let modified_at = if seconds > 0 && (returned.commonattr & ATTR_CMN_MODTIME) != 0 {
        Some(
            (seconds as u64)
                .saturating_mul(1000)
                .saturating_add((nanoseconds.max(0) as u64) / 1_000_000),
        )
    } else {
        None
    };
    Ok(Entry {
        name: OsString::from_vec(name),
        kind,
        logical_size: file_length,
        allocated_size: file_allocated_size,
        modified_at,
        device,
        file_id,
        link_count,
        clone_evidence,
    })
}

fn decoded_file_sizes(
    returned_file_attributes: u32,
    raw_allocated_size: i64,
    raw_data_length: i64,
) -> (u64, u64) {
    let allocated_size = if (returned_file_attributes & ATTR_FILE_ALLOCSIZE) != 0 {
        raw_allocated_size.max(0) as u64
    } else {
        0
    };
    let logical_size = if (returned_file_attributes & ATTR_FILE_DATALENGTH) != 0 {
        raw_data_length.max(0) as u64
    } else {
        0
    };
    (allocated_size, logical_size)
}

fn take<T: Copy>(buffer: &[u8], cursor: &mut usize) -> io::Result<T> {
    let value = read::<T>(buffer, *cursor)?;
    *cursor += std::mem::size_of::<T>();
    Ok(value)
}

fn read<T: Copy>(buffer: &[u8], offset: usize) -> io::Result<T> {
    let end = offset
        .checked_add(std::mem::size_of::<T>())
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "bulk attribute overflow"))?;
    if end > buffer.len() {
        return Err(io::Error::new(
            io::ErrorKind::UnexpectedEof,
            "truncated bulk attributes",
        ));
    }
    // SAFETY: Bounds are validated against the bytes returned by the OS before this potentially unaligned pointer is read.
    Ok(unsafe { ptr::read_unaligned(buffer.as_ptr().add(offset).cast::<T>()) })
}

trait OsStringBytes {
    fn as_bytes(&self) -> &[u8];
}

impl OsStringBytes for OsString {
    fn as_bytes(&self) -> &[u8] {
        use std::os::unix::ffi::OsStrExt;
        self.as_os_str().as_bytes()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dataless_file_keeps_logical_size_with_zero_allocation() {
        let (allocated_size, logical_size) = decoded_file_sizes(
            ATTR_FILE_ALLOCSIZE | ATTR_FILE_DATALENGTH,
            0,
            8 * 1024 * 1024,
        );

        assert_eq!(allocated_size, 0);
        assert_eq!(logical_size, 8 * 1024 * 1024);
    }
}
