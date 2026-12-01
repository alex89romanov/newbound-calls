use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    use std::panic;
    for p in ["peer", "kind", "offer", "tab"] {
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
        let arg_0: String = o.get_string("peer");
        let arg_1: String = o.get_string("kind");
        let arg_2: String = o.get_string("offer");
        let arg_3: String = o.get_string("tab");
        call(arg_0, arg_1, arg_2, arg_3)
    }));
    match ax {
        Ok(ax) => {
            let mut result_obj = DataObject::new();
    result_obj.put_object("a", ax);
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

pub fn call(peer: String, kind: String, offer: String, tab: String) -> DataObject {
if !valid_peer(&peer) { return reply_err("not a peer id"); }
if !valid_kind(&kind) { return reply_err("kind must be audio or video"); }
if offer.is_empty() || offer.len() > MAX_SDP { return reply_err("bad offer"); }
if tab.len() > 64 { return reply_err("bad tab"); }
start_reaper();
let id = new_id();
let c = Call::new(&id, &peer, "out", &kind, &offer, &tab);
let pushed = with_calls(|v| {
  if v.iter().any(|x| x.state != "ended") { false } else { v.push(c.clone()); true }
});
if !pushed { return reply_err("You are already in a call."); }
let mut d = DataObject::new();
d.put_string("id", &id);
d.put_string("kind", &kind);
d.put_string("offer", &offer);
let fail: Option<String> = match remote(&peer, "ring", d) {
  Ok(m) if m == "RINGING" => None,
  Ok(m) if m == "BUSY" => Some("busy".into()),
  Ok(m) if m == "GLARE" => Some("glare".into()),
  Ok(_) => Some("failed".into()),
  Err(e) => Some(if e.starts_with("error") { "failed".to_string() } else { e }),
};
match fail {
  None => match find(&id) {
    Some(c) => { nudge(&c); reply_obj(call_object(&c, false)) }
    None => reply_err("The call ended."),
  },
  Some(r) => {
    if r == "busy" { finish(&id, "busy"); }
    else if r == "glare" { finish(&id, "glare"); } // they are calling us: their call rings here instead
    else {
      // It never rang (as far as we know): no history row. A timeout may still
      // have reached them, so tell them it's off.
      with_calls(|v| v.retain(|x| x.id != id));
      if r != "not_allowed" && r != "not_installed" { tell_hangup(&peer, &id, "cancelled"); }
    }
    let mut o = DataObject::new();
    o.put_string("id", &id);
    o.put_string("state", "ended");
    o.put_string("reason", &r);
    reply_obj(o)
  }
}

}
