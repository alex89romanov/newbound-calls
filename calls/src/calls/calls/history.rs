use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    ::flowlang::rustcmd::guard(&o, &["peer"], || {
        let arg_0: String = o.get_string("peer");
        history(arg_0)
    })
}

pub fn history(peer: String) -> DataObject {
if !peer.is_empty() && !valid_peer(&peer) { return reply_err("not a peer id"); }
if !peer.is_empty() {
  let mut changed = false;
  for r in history_rows() {
    if r.try_get_string("peer").unwrap_or_default() == peer && !r.try_get_boolean("seen").unwrap_or(true) { changed = true; break; }
  }
  if changed {
    edit_history(|rows| for r in rows.iter_mut() {
      if r.try_get_string("peer").unwrap_or_default() == peer { r.put_boolean("seen", true); }
    });
    let mut d = DataObject::new();
    d.put_string("peer", &peer);
    fire_event("calls", "HISTORY", d);
  }
}
let mut out = DataArray::new();
for r in history_rows() {
  let p = r.try_get_string("peer").unwrap_or_default();
  if !peer.is_empty() && !row_has(&r, &peer) { continue; }
  let mut o = r.clone();
  o.put_string("name", &peer_name(&p));
  out.push_object(o);
}
reply_list(out)

}
