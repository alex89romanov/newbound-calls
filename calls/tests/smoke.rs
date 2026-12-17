//! One instance, no peers: the commands a page uses, settings, history and
//! who may reach what. S01-S08.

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
    assert_eq!(j.get_object("data").get_string("version"), "7");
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
        for cmd in ["peers", "settings", "history", "active", "clear_history"] {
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
        ] {
            let t = c.call("calls", cmd, &params).text();
            assert!(!t.contains("\"status\":\"ok\"") && !t.contains("That call has ended") && !t.contains("\"ended\""), "{} answered a non-admin: {}", cmd, t);
        }
    }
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
