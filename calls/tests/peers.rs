//! Calls between real peers: P01-P10.
//!
//! These instances run the Peers app, whose LAN discovery broadcasts to
//! UDP 255.255.255.255:5770 and talks to whatever holds 5770 on this
//! machine. So they never run by default (`#[ignore]`), and when asked to,
//! they refuse unless the test process can see no network but loopback.
//! On Linux, run them in a fresh user + network namespace:
//!
//!     unshare -rn sh -c 'ip link set lo up && \
//!       CALLS_TEST_HOST=/path/to/host cargo test --offline --release \
//!       --features=serde_support --test peers -- --ignored'
//!
//! Three instances, a, b and c, are linked by address only: each lists the
//! others' device ids as users, then connects with peer.service.tcp_connect.
//! The pages are played by the tests: the SDPs are plain strings here (the
//! servers only carry them); tests/e2e drives real browsers.

mod common;
use common::*;

use ndata::dataobject::DataObject;
use std::time::{Duration, Instant};

/// Refuses to run unless the only network interface is loopback.
fn require_isolation() {
    // /proc/self/net/dev lists the interfaces of this process's network
    // namespace (/sys/class/net would show the host's).
    let mut names: Vec<String> = std::fs::read_to_string("/proc/self/net/dev")
        .map(|t| t.lines().skip(2).filter_map(|l| l.split(':').next()).map(|n| n.trim().to_string()).collect())
        .unwrap_or_default();
    names.sort();
    assert_eq!(names, vec!["lo".to_string()],
        "the peer tests start instances with LAN discovery; run them in a network namespace that has only loopback (see the top of tests/peers.rs)");
}

fn ok(r: &Response) -> DataObject {
    let j = r.json();
    assert_eq!(j.get_string("status"), "ok", "{}", r.text());
    j
}

fn data(r: &Response) -> DataObject { ok(r).get_object("data") }

fn err(r: &Response) -> String {
    let j = r.json();
    assert_ne!(j.get_string("status"), "ok", "{}", r.text());
    j.try_get_string("msg").unwrap_or_default()
}

fn wait_for(what: &str, mut f: impl FnMut() -> bool) {
    let end = Instant::now() + Duration::from_secs(60);
    while !f() {
        assert!(Instant::now() < end, "timed out waiting for {}", what);
        std::thread::sleep(Duration::from_millis(200));
    }
}

#[allow(dead_code)] // inst keeps the server running while the node lives
struct Node {
    inst: Instance,
    c: Client,
    id: String,
    port: u16,
    name: String,
}

impl Node {
    fn start(name: &str, port: u16) -> Node {
        let inst = Instance::start_with(&["app", "dev", "security", "peer", "calls"],
            &[("machineid", name), ("p2p_port", &port.to_string())]);
        let mut c = inst.login_admin();
        let id = ok(&c.get("/app/deviceid")).get_string("msg");
        Node { inst, c, id, port, name: name.to_string() }
    }

    /// Lists `other` as a peer user here, in `groups`.
    fn know(&mut self, other: &Node, groups: &[&str]) {
        let g: Vec<String> = groups.iter().map(|g| format!("\"{}\"", g)).collect();
        let body = format!(r#"{{"id":"{}","displayname":"{}","password":"{}","groups":[{}],"keepalive":true,"address":"127.0.0.1","port":{}}}"#,
            other.id, other.name, random_token(), g.join(","), other.port);
        ok(&self.c.post_json("/security/setuser", &body));
    }

    fn connect(&mut self, other: &Node) {
        let r = self.c.exec_cmd("peer", "service", "tcp_connect",
            &format!(r#"{{"uuid":"{}","ipaddr":"127.0.0.1","port":{}}}"#, other.id, other.port));
        ok(&r);
        let id = other.id.clone();
        let c = &mut self.c;
        wait_for("the link", || {
            let j = ok(&c.get("/peer/peers"));
            let a = j.get_array("data");
            (0..a.len()).map(|i| a.get_object(i)).any(|p| p.get_string("id") == id && p.try_get_boolean("connected").unwrap_or(false))
        });
    }

    fn call(&mut self, to: &Node, kind: &str, tab: &str) -> DataObject {
        data(&self.c.call("calls", "call", &[("peer", &to.id), ("kind", kind), ("offer", &format!("offer-from-{}", self.name)), ("tab", tab)]))
    }

    fn state(&mut self, id: &str) -> DataObject { data(&self.c.call("calls", "state", &[("id", id)])) }

    fn wait_state(&mut self, id: &str, want: &str) -> DataObject {
        let end = Instant::now() + Duration::from_secs(20);
        loop {
            let r = self.c.call("calls", "state", &[("id", id)]);
            let j = r.json();
            if j.get_string("status") == "ok" && j.get_object("data").get_string("state") == want {
                return j.get_object("data");
            }
            assert!(Instant::now() < end, "{}: call {} never became {}: {}", self.name, id, want, r.text());
            std::thread::sleep(Duration::from_millis(100));
        }
    }

    /// The page's report that the browsers connected.
    fn media(&mut self, id: &str) { data(&self.c.call("calls", "media", &[("id", id)])); }

    fn history(&mut self, peer: &str) -> Vec<DataObject> {
        let a = data_list(&self.c.call("calls", "history", &[("peer", peer)]));
        a
    }

    fn peer_row(&mut self, id: &str) -> DataObject {
        let a = ok(&self.c.call("calls", "peers", &[])).get_array("data");
        (0..a.len()).map(|i| a.get_object(i)).find(|p| p.get_string("id") == id).expect("peer listed")
    }
}

fn data_list(r: &Response) -> Vec<DataObject> {
    let a = ok(r).get_array("data");
    (0..a.len()).map(|i| a.get_object(i)).collect()
}

/// a, b and c, all linked; every one lets the others call (group calls),
/// except where a test changes it.
fn three() -> (Node, Node, Node) {
    let mut a = Node::start("peer-a", 40201);
    let mut b = Node::start("peer-b", 40202);
    let mut c = Node::start("peer-c", 40203);
    a.know(&b, &["calls"]); a.know(&c, &["calls"]);
    b.know(&a, &["calls"]); b.know(&c, &["calls"]);
    c.know(&a, &["calls"]); c.know(&b, &["calls"]);
    a.connect(&b); a.connect(&c); b.connect(&c);
    (a, b, c)
}

#[test]
#[ignore = "starts instances with LAN discovery; run in an isolated network namespace (see the file header)"]
fn p01_to_p10_calls_between_peers() {
    require_isolation();
    let (mut a, mut b, mut c) = three();

    // P01: hello. The peers can see each other's Calls.
    let d = data(&a.c.call("calls", "check", &[("peer", &b.id)]));
    assert_eq!(d.get_string("state"), "ok", "{}", d.to_string());
    assert_eq!(d.get_string("version"), "1");
    assert!(a.peer_row(&b.id).get_boolean("allow"), "a lets b call (calls group)");

    // P02: a video call rings b and b answers; a second tab of b can't.
    let call = a.call(&b, "video", "tab-a");
    assert_eq!(call.get_string("state"), "ringing", "{}", call.to_string());
    let id = call.get_string("id");
    let act = data_list(&b.c.call("calls", "active", &[]));
    assert_eq!(act.len(), 1);
    assert_eq!(act[0].get_string("id"), id);
    assert_eq!(act[0].get_string("dir"), "in");
    assert_eq!(act[0].get_string("peer"), a.id);
    assert_eq!(act[0].get_string("name"), "peer-a");
    let s = b.state(&id);
    assert_eq!(s.get_string("offer"), "offer-from-peer-a", "the page reads the offer through state");
    assert_eq!(s.get_string("kind"), "video");
    let d = data(&b.c.call("calls", "answer", &[("id", &id), ("sdp", "answer-from-b"), ("tab", "tab-b1")]));
    assert_eq!(d.get_string("state"), "live");
    assert_eq!(err(&b.c.call("calls", "answer", &[("id", &id), ("sdp", "x"), ("tab", "tab-b2")])), "This call was answered on another tab.");
    let s = a.wait_state(&id, "live");
    assert_eq!(s.get_string("answer"), "answer-from-b");

    // P03: busy. c calls b while b is on the call: c hears busy, b sees a missed call.
    let d = c.call(&b, "audio", "tab-c");
    assert_eq!(d.get_string("state"), "ended");
    assert_eq!(d.get_string("reason"), "busy");
    assert_eq!(c.history(&b.id)[0].get_string("result"), "busy");
    let row = b.peer_row(&c.id);
    assert_eq!(row.get_int("missed"), 1, "{}", row.to_string());
    // And b itself can't start a second call.
    assert_eq!(err(&b.c.call("calls", "call", &[("peer", &c.id), ("kind", "audio"), ("offer", "o"), ("tab", "t")])), "You are already in a call.");

    // P04: renegotiation (ICE restart) crosses through the signal doors.
    data(&a.c.call("calls", "signal", &[("id", &id), ("sigtype", "offer"), ("sdp", "restart-offer")]));
    let s = b.state(&id);
    assert_eq!(s.get_int("signal"), 1);
    assert_eq!(s.get_string("signal_type"), "offer");
    assert_eq!(s.get_string("signal_sdp"), "restart-offer");
    data(&b.c.call("calls", "signal", &[("id", &id), ("sigtype", "answer"), ("sdp", "restart-answer")]));
    assert_eq!(a.state(&id).get_string("signal_sdp"), "restart-answer");

    // P05: someone else can't touch the call: c's connection to a is not b's.
    let r = c.c.exec_cmd("peer", "service", "exec", &format!(
        r#"{{"uuid":"{}","app":"calls","cmd":"answered","params":{{"id":"{}","answer":"evil"}}}}"#, a.id, id));
    assert!(!r.text().contains(r#""msg":"OK""#), "{}", r.text());
    let r = c.c.exec_cmd("peer", "service", "exec", &format!(
        r#"{{"uuid":"{}","app":"calls","cmd":"remote_hangup","params":{{"id":"{}","reason":"hangup"}}}}"#, a.id, id));
    let _ = r;
    assert_eq!(a.state(&id).get_string("state"), "live", "c's hang-up did nothing");

    // P06: the browsers connect, talk, a hangs up; it ends on both sides and
    // lands in both histories.
    a.media(&id); b.media(&id);
    std::thread::sleep(Duration::from_millis(1100));
    data(&a.c.call("calls", "hangup", &[("id", &id), ("reason", "hangup")]));
    b.wait_state(&id, "ended");
    let ha = a.history(&b.id);
    let hb = b.history(&a.id);
    assert_eq!(ha[0].get_string("result"), "answered");
    assert_eq!(ha[0].get_string("dir"), "out");
    assert_eq!(hb[0].get_string("result"), "answered");
    assert_eq!(hb[0].get_string("dir"), "in");
    assert!(ha[0].get_int("dur") >= 1, "{}", ha[0].to_string());

    // P06b: answered, but the browsers never connected: "failed" on both sides,
    // whatever the duration.
    let idf = a.call(&b, "audio", "tab-a").get_string("id");
    b.wait_state(&idf, "ringing");
    data(&b.c.call("calls", "answer", &[("id", &idf), ("sdp", "ans"), ("tab", "tab-b")]));
    a.wait_state(&idf, "live");
    std::thread::sleep(Duration::from_millis(1100));
    data(&a.c.call("calls", "hangup", &[("id", &idf), ("reason", "failed")]));
    b.wait_state(&idf, "ended");
    assert_eq!(a.history(&b.id)[0].get_string("result"), "failed");
    assert_eq!(b.history(&a.id)[0].get_string("result"), "failed");

    // P06c: answered, but hung up before the browsers connected: cancelled, not answered.
    let idc = a.call(&b, "audio", "tab-a").get_string("id");
    b.wait_state(&idc, "ringing");
    data(&b.c.call("calls", "answer", &[("id", &idc), ("sdp", "ans"), ("tab", "tab-b")]));
    a.wait_state(&idc, "live");
    data(&a.c.call("calls", "hangup", &[("id", &idc), ("reason", "hangup")]));
    b.wait_state(&idc, "ended");
    assert_eq!(a.history(&b.id)[0].get_string("result"), "cancelled");
    assert_eq!(b.history(&a.id)[0].get_string("result"), "cancelled");

    // P07: decline.
    let id2 = a.call(&b, "audio", "tab-a").get_string("id");
    b.wait_state(&id2, "ringing");
    data(&b.c.call("calls", "decline", &[("id", &id2)]));
    let s = a.wait_state(&id2, "ended");
    assert_eq!(s.get_string("reason"), "declined");
    assert_eq!(a.history(&b.id)[0].get_string("result"), "declined");
    assert_eq!(b.history(&a.id)[0].get_string("result"), "declined");

    // P08: the caller cancels: a missed call at b, unseen until b opens a.
    let id3 = a.call(&b, "video", "tab-a").get_string("id");
    b.wait_state(&id3, "ringing");
    data(&a.c.call("calls", "hangup", &[("id", &id3), ("reason", "cancelled")]));
    b.wait_state(&id3, "ended");
    assert_eq!(a.history(&b.id)[0].get_string("result"), "cancelled");
    assert_eq!(b.peer_row(&a.id).get_int("missed"), 1);
    let all = b.history("");
    assert_eq!(all[0].get_string("result"), "missed");
    assert!(!all[0].get_boolean("seen"));
    let _ = b.history(&a.id); // opening a's page marks them seen
    assert_eq!(b.peer_row(&a.id).get_int("missed"), 0);

    // P08b: on a Newbound with Alerts (mraiser/newbound#76), both missed calls
    // (P03's busy one from c, P08's cancelled one from a) are in b's alerts,
    // record-only, for "While you were away". An older Newbound has no
    // app.alerts: nothing to check there.
    if b.inst.dir.join("data").join("app").join("_ASSETS").join("alerts-sw.js").is_file() {
        // The rows (record-only alerts never reach the pages' poll, `since`).
        let file = b.inst.dir.join("runtime").join("app").join("alerts").join("recent.json");
        let missed = |text: &str| -> Vec<DataObject> {
            let a = DataObject::from_string(text).get_array("rows");
            (0..a.len()).map(|i| a.get_object(i)).filter(|r| r.get_string("kind") == "calls.missed").collect()
        };
        let mut recent = String::new();
        wait_for("the missed-call alerts", || {
            recent = std::fs::read_to_string(&file).unwrap_or_default();
            !recent.is_empty() && missed(&recent).len() >= 2
        });
        let rows = missed(&recent);
        assert_eq!(rows.len(), 2, "one alert per missed call: {}", recent);
        for r in &rows { assert!(r.get_boolean("record_only"), "{}", r.to_string()); }
        assert!(rows.iter().any(|r| r.get_string("url") == format!("../calls/index.html#call={}", c.id)
            && r.get_string("title").starts_with("Missed audio call from ")), "{}", recent);
        assert!(rows.iter().any(|r| r.get_string("url") == format!("../calls/index.html#call={}", a.id)
            && r.get_string("title").starts_with("Missed video call from ")), "{}", recent);
        // "While you were away", for a browser last here after the first one: the second.
        let after = rows[0].get_int("seq");
        let d = ok(&b.c.exec_cmd("app", "alerts", "away", &format!(r#"{{"seq":{}}}"#, after))).get_object("data");
        let g = d.get_array("groups");
        let g: Vec<DataObject> = (0..g.len()).map(|i| g.get_object(i)).filter(|g| g.get_string("kind") == "calls.missed").collect();
        assert_eq!(g.len(), 1, "{}", d.to_string());
        assert_eq!(g[0].get_int("count"), 1, "{}", d.to_string());
    }

    // P09: permission. b takes a out of its Calls group: a can't ring b any more.
    let d = data(&b.c.call("calls", "set_allow", &[("peer", &a.id), ("allow", "false")]));
    assert!(!d.get_boolean("allow"));
    assert!(!b.peer_row(&a.id).get_boolean("allow"));
    let d = data(&a.c.call("calls", "check", &[("peer", &b.id)]));
    assert_eq!(d.get_string("state"), "not_allowed", "{}", d.to_string());
    let d = a.call(&b, "audio", "tab-a");
    assert_eq!(d.get_string("reason"), "not_allowed", "{}", d.to_string());
    assert_eq!(data_list(&b.c.call("calls", "active", &[])).len(), 0, "nothing rang at b");
    // The switch kept everything else in a's user record at b. Newbound no
    // longer hands out passwords (newbound dabef22f), so the password is
    // checked in b's users file: still there, not blanked by the switch.
    let users = ok(&b.c.get("/security/users"));
    let ua = users.get_object("data").get_object(&a.id);
    assert_eq!(ua.get_string("displayname"), "peer-a");
    assert!(!ua.has("password"), "the users reply carries no password");
    let rec = std::fs::read_to_string(b.inst.dir.join("users").join(format!("{}.properties", a.id))).unwrap();
    assert!(rec.lines().any(|l| l.starts_with("password=") && l.len() > "password=".len()), "a's password at b survived the switch");
    // And back on.
    assert!(data(&b.c.call("calls", "set_allow", &[("peer", &a.id), ("allow", "true")])).get_boolean("allow"));
    assert_eq!(data(&a.c.call("calls", "check", &[("peer", &b.id)])).get_string("state"), "ok");

    // P10: saving the chat. Off by default: nothing kept; on: kept with the row.
    let id4 = a.call(&b, "audio", "tab-a").get_string("id");
    b.wait_state(&id4, "ringing");
    data(&b.c.call("calls", "answer", &[("id", &id4), ("sdp", "ans"), ("tab", "tab-b")]));
    a.wait_state(&id4, "live");
    a.media(&id4); b.media(&id4);
    data(&a.c.call("calls", "hangup", &[("id", &id4), ("reason", "hangup")]));
    b.wait_state(&id4, "ended");
    let chat = r#"[{"me":true,"t":"hello","at":1},{"me":false,"t":"hi back","at":2}]"#;
    assert!(!data(&a.c.call("calls", "save_chat", &[("id", &id4), ("chat", chat)])).get_boolean("saved"));
    assert!(!a.history(&b.id)[0].has("chat"));
    data(&b.c.call("calls", "set_setting", &[("key", "save_chat"), ("value", "true")]));
    assert!(data(&b.c.call("calls", "save_chat", &[("id", &id4), ("chat", chat)])).get_boolean("saved"));
    let h = b.history(&a.id);
    assert_eq!(h[0].get_array("chat").len(), 2);
    assert_eq!(h[0].get_array("chat").get_object(1).get_string("t"), "hi back");

    drop(c);
}

#[test]
#[ignore = "starts instances with LAN discovery; run in an isolated network namespace (see the file header)"]
fn p11_offline_and_not_installed() {
    require_isolation();
    let mut a = Node::start("peer-a", 40211);
    // A peer without Calls installed.
    let inst_b = Instance::start_with(&["app", "dev", "security", "peer"], &[("machineid", "peer-b"), ("p2p_port", "40212")]);
    let mut cb = inst_b.login_admin();
    let idb = ok(&cb.get("/app/deviceid")).get_string("msg");
    let b = Node { inst: inst_b, c: cb, id: idb, port: 40212, name: "peer-b".into() };
    let mut b = b;
    a.know(&b, &["calls"]);
    b.know(&a, &["admin"]);
    a.connect(&b);
    let d = data(&a.c.call("calls", "check", &[("peer", &b.id)]));
    assert_eq!(d.get_string("state"), "not_installed", "{}", d.to_string());
    let d = a.call(&b, "audio", "t");
    assert_eq!(d.get_string("reason"), "not_installed", "{}", d.to_string());
    // The peer goes away: offline, fast.
    let bid = b.id.clone();
    drop(b);
    wait_for("the link to drop", || {
        let j = ok(&a.c.get("/peer/peers"));
        let arr = j.get_array("data");
        !(0..arr.len()).map(|i| arr.get_object(i)).any(|p| p.get_string("id") == bid && p.try_get_boolean("connected").unwrap_or(false))
    });
    let t0 = Instant::now();
    let d = data(&a.c.call("calls", "check", &[("peer", &bid)]));
    assert_eq!(d.get_string("state"), "offline", "{}", d.to_string());
    assert!(t0.elapsed() < Duration::from_secs(10));
}

#[test]
#[ignore = "starts instances with LAN discovery; run in an isolated network namespace (see the file header)"]
fn p12_both_call_each_other_at_once() {
    require_isolation();
    let mut a = Node::start("peer-a", 40221);
    let mut b = Node::start("peer-b", 40222);
    a.know(&b, &["calls"]); b.know(&a, &["calls"]);
    a.connect(&b);
    // Each places a call to the other at the same moment.
    let (ida, idb) = (a.id.clone(), b.id.clone());
    let (pa, pb) = (a.inst.port, b.inst.port);
    let (pwa, pwb) = (a.inst.admin_password.clone(), b.inst.admin_password.clone());
    let _ = (pa, pb, pwa, pwb);
    let ta = std::thread::spawn({ let mut c = a.inst.login_admin(); let to = idb.clone(); move || {
        c.call("calls", "call", &[("peer", &to), ("kind", "audio"), ("offer", "oa"), ("tab", "ta")]).text() } });
    let tb = std::thread::spawn({ let mut c = b.inst.login_admin(); let to = ida.clone(); move || {
        c.call("calls", "call", &[("peer", &to), ("kind", "audio"), ("offer", "ob"), ("tab", "tb")]).text() } });
    let (ra, rb) = (ta.join().unwrap(), tb.join().unwrap());
    // Exactly one call survives and rings on the other side; nobody hears "busy".
    std::thread::sleep(Duration::from_millis(800));
    let act_a = data_list(&a.c.call("calls", "active", &[]));
    let act_b = data_list(&b.c.call("calls", "active", &[]));
    assert_eq!(act_a.len(), 1, "a: {} / {}", ra, rb);
    assert_eq!(act_b.len(), 1, "b: {} / {}", ra, rb);
    assert_eq!(act_a[0].get_string("id"), act_b[0].get_string("id"), "the same call on both sides");
    assert!(!ra.contains("\"busy\"") && !rb.contains("\"busy\""), "{} / {}", ra, rb);
    // Which one survives depends on timing (a call that hasn't reached the
    // other side yet simply gets its ring); when both rings cross, the device
    // with the smaller id keeps its call. Either way it's one call, not two busy ones.
    assert_ne!(act_a[0].get_string("dir"), act_b[0].get_string("dir"));
    for h in a.history("").iter().chain(b.history("").iter()) {
        assert_ne!(h.get_string("result"), "missed", "no missed call from the glare: {}", h.to_string());
    }
}

#[test]
#[ignore = "starts instances with LAN discovery; run in an isolated network namespace (see the file header)"]
fn p13_a_peer_cannot_flood_rings() {
    require_isolation();
    let mut a = Node::start("peer-a", 40231);
    let mut b = Node::start("peer-b", 40232);
    a.know(&b, &["calls"]); b.know(&a, &["calls"]);
    a.connect(&b);
    let mut refused = 0;
    for i in 0..9 {
        let r = a.c.exec_cmd("peer", "service", "exec", &format!(
            r#"{{"uuid":"{}","app":"calls","cmd":"ring","params":{{"id":"flood{}","kind":"audio","offer":"x"}}}}"#, b.id, i));
        let t = r.text();
        if t.contains("too many calls") { refused += 1; }
        let _ = a.c.exec_cmd("peer", "service", "exec", &format!(
            r#"{{"uuid":"{}","app":"calls","cmd":"remote_hangup","params":{{"id":"flood{}","reason":"cancelled"}}}}"#, b.id, i));
    }
    assert_eq!(refused, 3, "6 rings a minute, then refused");
    assert!(b.history(&a.id).len() <= 6);
}
