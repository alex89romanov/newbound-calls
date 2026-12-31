//! One instance, no peers: the commands a page uses, settings, history and
//! who may reach what. S01-S11 (S10, S11: recordings, Calls 8), S12 (Made by others: FFmpeg).

mod common;
use common::*;

use ndata::dataobject::DataObject;
use std::time::{Duration, Instant};

fn ok(r: &Response) -> DataObject {
    let j = r.json();
    assert_eq!(j.get_string("status"), "ok", "{}", r.text());
    j
}

fn err(r: &Response) -> String {
    let j = r.json();
    assert_ne!(j.get_string("status"), "ok", "{}", r.text());
    j.try_get_string("msg").unwrap_or_default()
}

#[test]
fn s01_loads_and_answers() {
    let inst = Instance::start();
    let mut c = inst.login_admin();
    let j = ok(&c.call("calls", "about", &[]));
    assert_eq!(j.get_object("data").get_string("version"), "8");
    assert_eq!(j.get_object("data").get_string("name"), "NEWBOUND_TEST", "this device's name, for a recording's own tile");
    // No peers on a fresh instance.
    let j = ok(&c.call("calls", "peers", &[]));
    assert_eq!(j.get_array("data").len(), 0);
    let j = ok(&c.call("calls", "active", &[]));
    assert_eq!(j.get_array("data").len(), 0);
}

#[test]
fn s02_settings_default_and_change() {
    let inst = Instance::start();
    let mut c = inst.login_admin();
    let s = ok(&c.call("calls", "settings", &[])).get_object("data");
    assert!(!s.get_boolean("save_chat"), "saving chat is off by default");
    assert!(s.get_boolean("ring_sound"));
    let s = ok(&c.call("calls", "set_setting", &[("key", "save_chat"), ("value", "true")])).get_object("data");
    assert!(s.get_boolean("save_chat"));
    let s = ok(&c.call("calls", "settings", &[])).get_object("data");
    assert!(s.get_boolean("save_chat"), "kept");
    assert!(inst.data_dir().join("settings.json").is_file());
    let e = err(&c.call("calls", "set_setting", &[("key", "nope"), ("value", "true")]));
    assert_eq!(e, "unknown setting");
    // Calls 7: "Always allow <name>" for AI notes, a list of peer ids kept with the other settings.
    assert_eq!(s.get_array("notes_always").len(), 0, "nobody is always allowed at first");
    let p = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    for _ in 0..2 {
        let s = ok(&c.call("calls", "notes_always", &[("peer", p), ("on", "true")])).get_object("data");
        assert_eq!(s.get_array("notes_always").len(), 1, "added once, never twice");
        assert!(s.get_boolean("save_chat"), "the other settings are kept");
    }
    let s = ok(&c.call("calls", "set_setting", &[("key", "ring_sound"), ("value", "false")])).get_object("data");
    assert_eq!(s.get_array("notes_always").get_string(0), p, "set_setting keeps the list");
    let s = ok(&c.call("calls", "notes_always", &[("peer", p), ("on", "false")])).get_object("data");
    assert_eq!(s.get_array("notes_always").len(), 0, "removed");
}

#[test]
fn s03_doors_refuse_a_web_session() {
    // The doors take the caller from the connection; a browser session,
    // even an admin's, is not a peer connection.
    let inst = Instance::start();
    let mut c = inst.login_admin();
    for (cmd, params) in [
        ("hello", vec![]),
        ("ring", vec![("id", "c1"), ("kind", "audio"), ("offer", "v=0")]),
        ("answered", vec![("id", "c1"), ("answer", "v=0")]),
        ("remote_hangup", vec![("id", "c1"), ("reason", "hangup")]),
        ("remote_signal", vec![("id", "c1"), ("sigtype", "offer"), ("sdp", "v=0")]),
        ("ring_group", vec![("id", "c1"), ("kind", "audio"), ("offer", "v=0"), ("room", r#"{"room":"r1","host":"aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee","members":[]}"#)]),
    ] {
        let r = c.call("calls", cmd, &params);
        let t = r.text();
        assert!(t.contains("peer connections only"), "{}: {}", cmd, t);
    }
    assert_eq!(ok(&c.call("calls", "active", &[])).get_array("data").len(), 0, "nothing started ringing");
}

#[test]
fn s04_page_commands_are_admin_only() {
    let inst = Instance::start();
    for mut c in [inst.client(), inst.login_user()] {
        for cmd in ["peers", "settings", "history", "active", "clear_history", "notices"] {
            let r = c.call("calls", cmd, &[("peer", "")]);
            let t = r.text();
            assert!(!t.contains("\"status\":\"ok\""), "{} answered a non-admin: {}", cmd, t);
        }
        // Calls 6 groups: full parameters, so only the login can refuse them.
        let p = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
        for (cmd, params) in [
            ("invite", vec![("room", "r1"), ("peer", p), ("kind", "audio"), ("offer", "v=0"), ("tab", "t")]),
            ("room", vec![("room", "r1"), ("host", p), ("members", "[]")]),
            ("leave", vec![("room", "r1"), ("reason", "hangup")]),
            ("notes_always", vec![("peer", p), ("on", "true")]),
            // Calls 8 recordings.
            ("rec_start", vec![("id", "c1"), ("mode", "av"), ("mime", "video/webm")]),
            ("rec_chunk", vec![("file", "c1-1.webm"), ("seq", "0"), ("at", "1"), ("data", "x")]),
            ("rec_stop", vec![("file", "c1-1.webm")]),
            ("rec_get", vec![("file", "c1-1.webm")]),
            ("rec_delete", vec![("file", "c1-1.webm")]),
            ("rec_always", vec![("peer", p), ("on", "true")]),
        ] {
            let t = c.call("calls", cmd, &params).text();
            assert!(!t.contains("\"status\":\"ok\"") && !t.contains("That call has ended") && !t.contains("\"ended\""), "{} answered a non-admin: {}", cmd, t);
            assert!(t.contains("UNAUTHORIZED"), "{} answered a non-admin: {}", cmd, t);
        }
        // A real file upload is refused too, and nothing was written.
        let t = c.post_multipart_file("/calls/rec_chunk", &[("file", "c1-1.webm"), ("seq", "0"), ("at", "1")], "data", b"piece").text();
        assert!(t.contains("UNAUTHORIZED"), "rec_chunk upload answered a non-admin: {}", t);
        let t = c.get("/calls/rec_get?file=c1-1.webm").text();
        assert!(t.contains("UNAUTHORIZED"), "rec_get (GET) answered a non-admin: {}", t);
    }
    assert!(!inst.data_dir().join("recordings").join("c1-1.webm").exists(), "no recording was started");
}

#[test]
fn s05_bad_input_is_refused() {
    let inst = Instance::start();
    let mut c = inst.login_admin();
    assert_eq!(err(&c.call("calls", "call", &[("peer", "../../etc"), ("kind", "audio"), ("offer", "v=0"), ("tab", "t")])), "not a peer id");
    let p = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    assert_eq!(err(&c.call("calls", "call", &[("peer", p), ("kind", "fax"), ("offer", "v=0"), ("tab", "t")])), "kind must be audio or video");
    assert_eq!(err(&c.call("calls", "call", &[("peer", p), ("kind", "audio"), ("offer", ""), ("tab", "t")])), "bad offer");
    assert_eq!(err(&c.call("calls", "check", &[("peer", "x")])), "not a peer id");
    assert_eq!(err(&c.call("calls", "history", &[("peer", "x/..")])), "not a peer id");
    assert_eq!(err(&c.call("calls", "set_allow", &[("peer", "x"), ("allow", "true")])), "not a peer id");
    assert_eq!(err(&c.call("calls", "notes_always", &[("peer", "../x"), ("on", "true")])), "not a peer id");
    assert_eq!(err(&c.call("calls", "state", &[("id", "nope")])), "That call has ended.");
    // Calls 6 groups.
    assert_eq!(err(&c.call("calls", "invite", &[("room", "../x"), ("peer", p), ("kind", "audio"), ("offer", "v=0"), ("tab", "t")])), "bad room");
    assert_eq!(err(&c.call("calls", "invite", &[("room", "r1"), ("peer", "x"), ("kind", "audio"), ("offer", "v=0"), ("tab", "t")])), "not a peer id");
    assert_eq!(err(&c.call("calls", "invite", &[("room", "r1"), ("peer", p), ("kind", "audio"), ("offer", "v=0"), ("tab", "t")])), "That call has ended.");
    assert_eq!(err(&c.call("calls", "room", &[("room", "r1"), ("host", "x"), ("members", "[]")])), "bad host");
    assert_eq!(err(&c.call("calls", "room", &[("room", "r1"), ("host", p), ("members", r#"[{"id":"../x"}]"#)])), "bad member");
    assert_eq!(err(&c.call("calls", "room", &[("room", "r1"), ("host", p), ("members", "[]")])), "That call has ended.");
    let ten: Vec<String> = (0..10).map(|i| format!(r#"{{"id":"aaaaaaaa-bbbb-cccc-dddd-00000000000{}"}}"#, i)).collect();
    assert_eq!(err(&c.call("calls", "room", &[("room", "r1"), ("host", p), ("members", &format!("[{}]", ten.join(",")))])), "too many people");
    assert_eq!(err(&c.call("calls", "leave", &[("room", "../x"), ("reason", "hangup")])), "bad room");
    assert!(!ok(&c.call("calls", "leave", &[("room", "r1"), ("reason", "hangup")])).get_object("data").get_boolean("ended"), "no such room: nothing ends");
}

#[test]
fn s06_calling_an_unknown_peer_never_rings() {
    let inst = Instance::start();
    let mut c = inst.login_admin();
    let p = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    let d = ok(&c.call("calls", "call", &[("peer", p), ("kind", "audio"), ("offer", "v=0"), ("tab", "t1")])).get_object("data");
    assert_eq!(d.get_string("state"), "ended");
    assert_eq!(d.get_string("reason"), "offline", "{}", d.to_string());
    // A call that never rang leaves no history row and no call behind.
    assert_eq!(ok(&c.call("calls", "history", &[("peer", "")])).get_array("data").len(), 0);
    assert_eq!(ok(&c.call("calls", "active", &[])).get_array("data").len(), 0);
    let d = ok(&c.call("calls", "check", &[("peer", p)])).get_object("data");
    assert_eq!(d.get_string("state"), "offline");
}

#[test]
fn s07_registers_the_dashboard_tile() {
    // The boot timer (2 s) adds calls:tile to the runtime record
    // controls_available, which the Peers dashboard's Add Control lists.
    let inst = Instance::start();
    let f = inst.dir.join("data").join("runtime").join("cont").join("rols").join("_ava").join("ilab").join("controls_available");
    let end = Instant::now() + Duration::from_secs(20);
    loop {
        let t = std::fs::read_to_string(&f).unwrap_or_default();
        if t.contains("calls:tile") {
            assert!(t.contains(r#""title":"Call""#), "{}", t);
            assert!(t.contains(r#""big":false"#), "an icon tile: {}", t);
            break;
        }
        assert!(Instant::now() < end, "calls:tile never registered\n{}", inst.log());
        std::thread::sleep(Duration::from_millis(250));
    }
}

#[test]
fn s08_clear_history_and_save_chat_without_a_call() {
    let inst = Instance::start();
    let mut c = inst.login_admin();
    ok(&c.call("calls", "clear_history", &[]));
    // With the setting off nothing is saved.
    let d = ok(&c.call("calls", "save_chat", &[("id", "c1"), ("chat", r#"[{"me":true,"t":"hi","at":1}]"#)])).get_object("data");
    assert!(!d.get_boolean("saved"));
    // With it on, a call id that is not in the history saves nothing either.
    ok(&c.call("calls", "set_setting", &[("key", "save_chat"), ("value", "true")]));
    let d = ok(&c.call("calls", "save_chat", &[("id", "c1"), ("chat", r#"[{"me":true,"t":"hi","at":1}]"#)])).get_object("data");
    assert!(!d.get_boolean("saved"));
}

#[test]
fn s09_registers_the_ring_plugin_once() {
    // The boot timer also registers calls.ring as a plugin on the ⌂ home
    // control (runtime/dev/plugins.json), so a call rings on any page. If
    // someone removes it, Calls doesn't put it back.
    let inst = Instance::start();
    let f = inst.dir.join("runtime").join("dev").join("plugins.json");
    let end = Instant::now() + Duration::from_secs(20);
    loop {
        if let Ok(t) = std::fs::read_to_string(&f) {
            if t.contains("calls-ring") {
                assert!(t.contains(r#""target_ctl": "home""#) && t.contains(r#""plugin_ctl": "ring""#), "{}", t);
                assert!(t.contains(r#""selector": ".nb-home-plugins""#), "{}", t);
                break;
            }
        }
        assert!(Instant::now() < end, "calls-ring never registered\n{}", inst.log());
        std::thread::sleep(Duration::from_millis(200));
    }
    let mut c = inst.login_admin();
    ok(&c.exec_cmd("dev", "code", "remove_plugin", r#"{"name":"calls-ring","author":"","nn_sessionid":""}"#));
    ok(&c.call("calls", "init", &[]));
    let t = std::fs::read_to_string(&f).unwrap();
    assert!(!t.contains("calls-ring"), "removed stays removed: {}", t);
}

/// One piece of a recording, sent as the page sends it: a multipart upload.
fn piece(c: &mut Client, file: &str, seq: i64, bytes: &[u8]) -> Response {
    c.post_multipart_file("/calls/rec_chunk", &[("file", file), ("seq", &seq.to_string()), ("at", &(1_797_000_000_000i64 + seq * 5000).to_string())], "data", bytes)
}

#[test]
fn s10_recordings_backend() {
    let inst = Instance::start();
    let mut c = inst.login_admin();
    // Bad input.
    assert_eq!(err(&c.call("calls", "rec_start", &[("id", "../x"), ("mode", "av"), ("mime", "video/webm")])), "bad call id");
    assert_eq!(err(&c.call("calls", "rec_start", &[("id", "c1"), ("mode", "x"), ("mime", "video/webm")])), "mode must be av, a or v");
    assert_eq!(err(&c.call("calls", "rec_start", &[("id", "c1"), ("mode", "av"), ("mime", "text/html")])), "unsupported recording type");
    for f in ["../settings.json", "c1-1.exe", "a/b.webm", "x.y.webm", ".webm"] {
        assert_eq!(err(&c.call("calls", "rec_get", &[("file", f)])), "bad file", "{}", f);
        assert_eq!(err(&c.call("calls", "rec_delete", &[("file", f)])), "bad file", "{}", f);
    }

    // Start: one file per recording, named after the call.
    let d = ok(&c.call("calls", "rec_start", &[("id", "c1"), ("mode", "av"), ("mime", "video/webm;codecs=vp9,opus")])).get_object("data");
    let file = d.get_string("file");
    assert_eq!(file, "c1-1.webm");
    assert_eq!(err(&c.call("calls", "rec_start", &[("id", "c1"), ("mode", "a"), ("mime", "audio/webm")])), "This call is already being recorded.");
    let path = inst.data_dir().join("recordings").join(&file);
    assert_eq!(std::fs::metadata(&path).unwrap().len(), 0, "an empty file to start with");

    // Pieces in order append byte-exact, also bytes that look like line ends and boundaries.
    let p0: Vec<u8> = (0..70_000u32).map(|i| (i.wrapping_mul(2_654_435_761) >> 13) as u8).collect();
    let mut p1 = b"\r\n--nbtest\r\nContent-Disposition: x\r\n\r\n\0\xff".to_vec();
    p1.extend((0..5_000u32).map(|i| (i % 251) as u8));
    p1.extend_from_slice(b"\r\n");
    let d = ok(&piece(&mut c, &file, 0, &p0)).get_object("data");
    assert_eq!(d.get_int("next"), 1);
    let d = ok(&piece(&mut c, &file, 1, &p1)).get_object("data");
    assert_eq!(d.get_int("bytes"), (p0.len() + p1.len()) as i64);
    // The same piece again (a retry after a lost answer) is let through once, not appended.
    assert_eq!(ok(&piece(&mut c, &file, 1, &p1)).get_object("data").get_int("next"), 2);
    // Out of order: refused, nothing written.
    assert!(err(&piece(&mut c, &file, 3, b"later")).contains("out of order"));
    assert!(err(&piece(&mut c, &file, 0, b"again")).contains("out of order"));
    let mut want = p0.clone();
    want.extend_from_slice(&p1);
    assert!(std::fs::read(&path).unwrap() == want, "pieces in order, byte for byte");

    // Over 2 MB: refused. Exactly 2 MB: taken.
    let big = vec![7u8; 2 * 1024 * 1024 + 1];
    assert!(err(&piece(&mut c, &file, 2, &big)).contains("too big"));
    let two = vec![9u8; 2 * 1024 * 1024];
    ok(&piece(&mut c, &file, 2, &two));
    want.extend_from_slice(&two);

    // A plain form field naming a file on disk is refused, wherever it points.
    let cfg = inst.dir.join("config.properties");
    for named in [cfg.to_string_lossy().to_string(), inst.data_dir().join("settings.json").to_string_lossy().to_string(), "/etc/passwd".to_string()] {
        let r = c.post_multipart("/calls/rec_chunk", &[("file", &file), ("seq", "3"), ("at", "1"), ("data", &named)]);
        assert_eq!(err(&r), "send the piece as a file upload", "{}", named);
    }
    // ... also through a link placed where uploads go.
    #[cfg(unix)]
    {
        let fake = inst.dir.join("tmp").join("newbound_uploads").join("fake");
        std::fs::create_dir_all(&fake).unwrap();
        std::os::unix::fs::symlink(&cfg, fake.join("upload_0")).unwrap();
        let r = c.post_multipart("/calls/rec_chunk", &[("file", &file), ("seq", "3"), ("at", "1"), ("data", &fake.join("upload_0").to_string_lossy())]);
        assert_eq!(err(&r), "send the piece as a file upload");
    }
    assert!(std::fs::read(&path).unwrap() == want, "nothing else was appended");
    assert_eq!(err(&piece(&mut c, "c9-1.webm", 0, b"x")), "not recording");

    // Open works while it records (what is there so far), as a download.
    let r = c.get(&format!("/calls/rec_get?file={}", file));
    assert_eq!(r.status, 200);
    assert!(r.body == want, "rec_get gives the file back");
    assert!(r.header("content-type").unwrap_or("").starts_with("video/webm"), "{:?}", r.headers);
    assert!(r.header("content-disposition").unwrap_or("").contains("attachment"), "{:?}", r.headers);
    // A range, so players can skip.
    let r = c.request("GET", &format!("/calls/rec_get?file={}", file), &[("Range", "bytes=10-19")], None);
    assert_eq!(r.status, 206);
    assert!(r.body == want[10..20].to_vec());
    assert_eq!(err(&c.call("calls", "rec_delete", &[("file", &file)])), "Stop the recording first.");

    // Stop: what the history row will get.
    let d = ok(&c.call("calls", "rec_stop", &[("file", &file)])).get_object("data");
    assert_eq!(d.get_int("bytes"), want.len() as i64);
    assert_eq!(d.get_string("mode"), "av");
    assert_eq!(err(&c.call("calls", "rec_stop", &[("file", &file)])), "not recording");
    assert_eq!(err(&piece(&mut c, &file, 3, b"x")), "not recording", "a stopped recording takes no more pieces");
    // A second recording of the same call gets the next name.
    let d = ok(&c.call("calls", "rec_start", &[("id", "c1"), ("mode", "a"), ("mime", "audio/webm;codecs=opus")])).get_object("data");
    assert_eq!(d.get_string("file"), "c1-2.webm");
    ok(&c.call("calls", "rec_stop", &[("file", "c1-2.webm")]));
    let d = ok(&c.call("calls", "rec_start", &[("id", "c2"), ("mode", "v"), ("mime", "video/mp4")])).get_object("data");
    assert_eq!(d.get_string("file"), "c2-1.mp4");
    ok(&c.call("calls", "rec_stop", &[("file", "c2-1.mp4")]));

    // Delete removes the file.
    ok(&c.call("calls", "rec_delete", &[("file", &file)]));
    assert!(!path.exists(), "deleted");
    assert_eq!(err(&c.call("calls", "rec_delete", &[("file", &file)])), "no such recording");
    assert_eq!(err(&c.call("calls", "rec_get", &[("file", &file)])), "no such recording");

    // "Always allow <name>" for recording, kept beside the notes list.
    let p = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    let s = ok(&c.call("calls", "settings", &[])).get_object("data");
    assert_eq!(s.get_array("rec_always").len(), 0, "nobody is always allowed at first");
    let s = ok(&c.call("calls", "rec_always", &[("peer", p), ("on", "true")])).get_object("data");
    assert_eq!(s.get_array("rec_always").get_string(0), p);
    let s = ok(&c.call("calls", "set_setting", &[("key", "ring_sound"), ("value", "false")])).get_object("data");
    assert_eq!(s.get_array("rec_always").len(), 1, "set_setting keeps it");
    assert_eq!(s.get_array("notes_always").len(), 0, "and the notes list is its own");
    assert_eq!(err(&c.call("calls", "rec_always", &[("peer", "../x"), ("on", "true")])), "not a peer id");
    let s = ok(&c.call("calls", "rec_always", &[("peer", p), ("on", "false")])).get_object("data");
    assert_eq!(s.get_array("rec_always").len(), 0);
}

#[test]
fn s11_recording_needs_free_disk() {
    // calls_rec_min_free_mb raises the 1 GB floor past any real disk.
    let inst = Instance::start_with_config(&[("calls_rec_min_free_mb", "999999999999")]);
    let mut c = inst.login_admin();
    assert_eq!(err(&c.call("calls", "rec_start", &[("id", "c1"), ("mode", "av"), ("mime", "video/webm")])), "Not enough free disk space to record (1 GB needed).");
    let dir = inst.data_dir().join("recordings");
    assert!(!dir.exists() || std::fs::read_dir(&dir).unwrap().next().is_none(), "no file made");
    // The real floor: this machine has room (the test runs on a dev box or CI).
    let inst = Instance::start();
    let mut c = inst.login_admin();
    ok(&c.call("calls", "rec_start", &[("id", "c1"), ("mode", "av"), ("mime", "video/webm")]));
}

/// A folder for a test's own PATH, holding a stand-in ffmpeg when `with_ffmpeg`.
fn path_dir(tag: &str, with_ffmpeg: bool) -> std::path::PathBuf {
    let d = std::env::temp_dir().join(format!("calls-s12-{}-{}", tag, std::process::id()));
    let _ = std::fs::remove_dir_all(&d);
    std::fs::create_dir_all(&d).unwrap();
    if with_ffmpeg {
        let f = d.join(if cfg!(windows) { "ffmpeg.exe" } else { "ffmpeg" });
        std::fs::write(&f, "#!/bin/sh\nexit 1\n").unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&f, std::fs::Permissions::from_mode(0o755)).unwrap();
        }
    }
    d
}

#[test]
fn s12_made_by_others_lists_ffmpeg_only_when_it_is_here() {
    // The notice (DESIGN.md §X.23): FFmpeg is listed only when Calls would find it, the way rec_stop runs it.
    let ids = |j: &DataObject| -> Vec<String> { j.get_array("items").objects().iter().map(|x| x.object().get_string("id")).collect() };
    let shape = |j: &DataObject| {
        assert_eq!(j.get_string("term"), "software");
        assert_eq!(j.get_array("before").len(), 0, "Calls never installs anything");
        assert_eq!(j.get_string("line"), "");
        let dev = j.get_string("device");
        assert!(["device", "Mac", "Windows PC"].contains(&dev.as_str()), "{}", dev);
    };

    // A stand-in ffmpeg on the PATH: listed, saying where it was found.
    let with = path_dir("with", true);
    let inst = Instance::start_with_path(with.as_os_str());
    let mut c = inst.login_admin();
    let j = ok(&c.call("calls", "notices", &[])).get_object("data");
    shape(&j);
    assert_eq!(ids(&j), ["ffmpeg"]);
    let it = j.get_array("items").get_object(0);
    assert_eq!(it.get_string("name"), "FFmpeg");
    assert!(it.get_string("tech").contains(&with.display().to_string()), "where it was found: {}", it.get_string("tech"));
    assert!(it.get_string("how").contains(&with.display().to_string()) && it.get_string("how").contains("nothing is re-encoded"), "{}", it.get_string("how"));
    assert_eq!(it.get_string("out"), "No");
    assert!(!it.get_boolean("outy"), "Calls gives it only files on this device");
    for k in ["tech", "license", "summary", "what", "why", "how", "spy", "license_text", "safe"] {
        assert!(!it.get_string(k).is_empty(), "FFmpeg has no {}", k);
    }
    assert!(it.get_array("notes").len() > 0, "FFmpeg has no footnotes");
    drop(c);
    drop(inst);
    let _ = std::fs::remove_dir_all(&with);

    // No ffmpeg on the PATH: nothing listed.
    let without = path_dir("without", false);
    let inst = Instance::start_with_path(without.as_os_str());
    let mut c = inst.login_admin();
    let j = ok(&c.call("calls", "notices", &[])).get_object("data");
    shape(&j);
    assert!(ids(&j).is_empty(), "listed without ffmpeg: {}", j.to_string());
    drop(c);
    drop(inst);
    let _ = std::fs::remove_dir_all(&without);
}
