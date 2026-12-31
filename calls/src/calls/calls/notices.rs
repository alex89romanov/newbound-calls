use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;
use std::path::PathBuf;

// ---- Made by others: the third-party software Calls uses (DESIGN.md §X.23: every app tells you what it uses that we didn't write) ----

/// "Mac", "Windows PC" or "device", for "on this …".
fn device_word() -> &'static str {
  match std::env::consts::OS { "macos" => "Mac", "windows" => "Windows PC", _ => "device" }
}

/// Where `std::process::Command::new("ffmpeg")` (Calls' remux after a recording) would find
/// FFmpeg, without running it. Unix: the PATH (`/bin:/usr/bin` when there is none), the first
/// file with an execute bit. Windows: Newbound's own folder, the system folders, then the
/// PATH, for ffmpeg.exe, the order Rust's standard library searches.
fn ffmpeg_path() -> Option<PathBuf> {
  let mut dirs: Vec<PathBuf> = Vec::new();
  let path = std::env::var_os("PATH");
  if cfg!(windows) {
    if let Some(d) = std::env::current_exe().ok().and_then(|p| p.parent().map(|d| d.to_path_buf())) { dirs.push(d); }
    if let Some(root) = std::env::var_os("SystemRoot") {
      let root = PathBuf::from(root);
      dirs.push(root.join("System32"));
      dirs.push(root.join("System"));
      dirs.push(root);
    }
    if let Some(p) = &path { dirs.extend(std::env::split_paths(p)); }
  } else {
    match &path {
      Some(p) => dirs.extend(std::env::split_paths(p)),
      None => { dirs.push(PathBuf::from("/bin")); dirs.push(PathBuf::from("/usr/bin")); }
    }
  }
  let name = if cfg!(windows) { "ffmpeg.exe" } else { "ffmpeg" };
  dirs.into_iter().filter(|d| !d.as_os_str().is_empty()).map(|d| d.join(name)).find(|f| runnable(f))
}

#[cfg(unix)]
fn runnable(f: &PathBuf) -> bool {
  use std::os::unix::fs::PermissionsExt;
  std::fs::metadata(f).map(|m| m.is_file() && m.permissions().mode() & 0o111 != 0).unwrap_or(false)
}
#[cfg(not(unix))]
fn runnable(f: &PathBuf) -> bool { f.is_file() }

fn ffmpeg_item(at: &str, d: &str) -> DataObject {
  let mut o = DataObject::new();
  o.put_string("id", "ffmpeg");
  o.put_string("name", "FFmpeg");
  o.put_string("tech", &format!("ffmpeg at {}", at));
  o.put_string("license", "LGPL or GPL");
  o.put_string("out", "No");
  o.put_boolean("outy", false);
  o.put_string("summary", &format!("Makes finished recordings easy to skip through, on this {}.", d));
  o.put_string("what", "A free, widely used program for audio and video files.");
  o.put_string("why", "So players show how long a recording is and can skip through it. Without it, recordings still play from the start, but some players don\u{2019}t show their length and can\u{2019}t skip.");
  o.put_string("how", &format!("When a recording made in Calls ends, Calls runs the ffmpeg at {} once on that file, in the background, on this {}. It copies the sound and picture into a new file as they are (nothing is re-encoded) and puts the new file in place of the old one. If FFmpeg fails, the recording stays as it was. MP4 recordings (from Safari) are left alone.", at, d));
  o.put_string("spy", &format!("FFmpeg can read from the internet when it\u{2019}s asked to, but Calls never asks. It gives FFmpeg only the recording\u{2019}s file and a new file next to it, both on this {}.", d));
  o.put_string("license_text", "LGPL or GPL, depending on how this copy was built (most Linux copies are GPL). It runs as its own program, so its license doesn\u{2019}t reach Newbound\u{2019}s code or your recordings.");
  o.put_string("safe", &format!("We never download or install it. Calls runs the copy already on this {}, and only to copy a recording as it is.", d));
  let mut n = DataArray::new();
  n.push_string("We can\u{2019}t vouch for a copy we didn\u{2019}t install. Get it from your system\u{2019}s installer or ffmpeg.org.");
  n.push_string("It\u{2019}s one of the most used programs of its kind, but it\u{2019}s still one we didn\u{2019}t write.");
  o.put_array("notes", n);
  o
}

pub fn execute(o: DataObject) -> DataObject {
    ::flowlang::rustcmd::guard(&o, &[], || {
        notices()
    })
}

pub fn notices() -> DataObject {
let d = device_word();
let mut items = DataArray::new();
if let Some(p) = ffmpeg_path() { items.push_object(ffmpeg_item(&p.display().to_string(), d)); }
let mut o = DataObject::new();
o.put_string("device", d);
o.put_string("term", "software");
o.put_array("before", DataArray::new());
o.put_string("line", "");
o.put_array("items", items);
reply_obj(o)

}
