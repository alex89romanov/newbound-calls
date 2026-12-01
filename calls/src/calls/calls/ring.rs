use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    use std::panic;
    for p in ["id", "kind", "offer", "nn_session"] {
        if !o.has(p) {
            let mut e = DataObject::new();
            e.put_string("status", "err");
            e.put_string("msg", &format!("missing required parameter: {}", p));
            let mut result_obj = DataObject::new();
            result_obj.put_object("a", e);
            return result_obj;
        }
    }
    let ax = panic::catch_unwind(panic::AssertUnwindSafe(|| {
        let arg_0: String = o.get_string("id");
        let arg_1: String = o.get_string("kind");
        let arg_2: String = o.get_string("offer");
        let arg_3: DataObject = o.get_object("nn_session");
        ring(arg_0, arg_1, arg_2, arg_3)
    }));
    match ax {
        Ok(ax) => {
            let mut result_obj = DataObject::new();
    result_obj.put_string("a", &ax);
            result_obj
        }
        Err(err) => {
            let mut err_obj = DataObject::new();
            err_obj.put_string("status", "err");

            let msg = if let Some(s) = err.downcast_ref::<&str>() {
                s.to_string()
            } else if let Some(s) = err.downcast_ref::<String>() {
                s.clone()
            } else {
                "Unknown panic occurred".to_string()
            };

            err_obj.put_string("msg", &msg);
            // Wrapped in the same `a` envelope a successful return uses.
            // Unwrapped, callers that unpack the envelope (newbound's
            // format_result, for one) report an opaque 500 — "Not an object:
            // DString(\"err\")" — instead of this message.
            let mut result_obj = DataObject::new();
            result_obj.put_object("a", err_obj);
            result_obj
        }
    }
}

pub fn ring(id: String, kind: String, offer: String, nn_session: DataObject) -> String {
let peer = caller(&nn_session);
start_reaper();
if !valid_id(&id) || !valid_kind(&kind) || offer.is_empty() || offer.len() > MAX_SDP { panic!("bad call"); }
if let Some(c) = find(&id) {
  if c.peer != peer { panic!("bad call"); }
  return if c.state == "ringing" { "RINGING".to_string() } else { "ENDED".to_string() };
}
if !ring_allowed(&peer) { panic!("too many calls"); }
let now = time();
let c = Call::new(&id, &peer, "in", &kind, &offer, "");
// Both calling each other at the same moment: the device with the larger id
// drops its own outgoing call and takes the incoming one; the other answers GLARE.
let mine = my_id();
// 0 = took the call, 1 = busy, 2 = keep my own call (GLARE), 3 = took it, dropping my call `yielded`
let mut yielded = String::new();
let outcome = with_calls(|v| {
  if !v.iter().any(|x| x.state != "ended") { v.push(c.clone()); return 0; }
  let glare = v.iter().find(|x| x.state == "ringing" && x.dir == "out" && x.peer == peer).map(|x| x.id.clone());
  let others = v.iter().filter(|x| x.state != "ended").count();
  match glare {
    Some(out_id) if others == 1 => {
      if mine.as_str() < peer.as_str() { 2 } else { yielded = out_id; 3 }
    }
    _ => 1,
  }
});
if outcome == 2 { return "GLARE".to_string(); }
if outcome == 3 {
  finish(&yielded, "glare");
  tell_hangup(&peer, &yielded, "glare");
  let pushed = with_calls(|v| { if v.iter().any(|x| x.state != "ended") { false } else { v.push(c.clone()); true } });
  if pushed { nudge(&c); return "RINGING".to_string(); }
}
if outcome != 0 {
  // Already on a call: the caller hears "busy", and it shows here as a missed call.
  let mut row = DataObject::new();
  row.put_string("id", &id);
  row.put_string("peer", &peer);
  row.put_string("dir", "in");
  row.put_string("kind", &kind);
  row.put_int("start", now);
  row.put_int("dur", 0);
  row.put_string("result", "missed");
  row.put_boolean("seen", false);
  add_history(row);
  let mut d = DataObject::new();
  d.put_string("peer", &peer);
  fire_event("calls", "HISTORY", d);
  return "BUSY".to_string();
}
nudge(&c);
"RINGING".to_string()

}
