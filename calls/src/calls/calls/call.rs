use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    ::flowlang::rustcmd::guard(&o, &["peer", "kind", "offer", "tab"], || {
        let arg_0: String = o.get_string("peer");
        let arg_1: String = o.get_string("kind");
        let arg_2: String = o.get_string("offer");
        let arg_3: String = o.get_string("tab");
        call(arg_0, arg_1, arg_2, arg_3)
    })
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
