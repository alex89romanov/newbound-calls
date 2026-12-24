use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    ::flowlang::rustcmd::guard(&o, &[], || {
        peers()
    })
}

pub fn peers() -> DataObject {
let rows = history_rows();
let mut out = DataArray::new();
for p in peer_list() {
  let id = p.try_get_string("id").unwrap_or_default();
  if !valid_peer(&id) { continue; }
  let groups = peer_groups(&id);
  let admin = groups.iter().any(|g| g == "admin");
  let mut o = DataObject::new();
  o.put_string("id", &id);
  o.put_string("name", &p.try_get_string("name").unwrap_or(id.clone()));
  o.put_boolean("connected", p.try_get_boolean("connected").unwrap_or(false));
  o.put_boolean("admin", admin);
  o.put_boolean("allow", admin || groups.iter().any(|g| g == "calls"));
  let mut missed = 0;
  let mut last: Option<DataObject> = None;
  for r in rows.iter() {
    // A group call counts under everyone who was in it, as history(peer) lists it.
    if !row_has(r, &id) { continue; }
    if last.is_none() { last = Some(brief(r)); }
    if r.try_get_string("result").unwrap_or_default() == "missed" && !r.try_get_boolean("seen").unwrap_or(true) { missed += 1; }
  }
  if let Some(l) = last { o.put_object("last", l); }
  o.put_int("missed", missed);
  out.push_object(o);
}
reply_list(out)

}
