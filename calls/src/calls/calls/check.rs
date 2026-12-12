use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    ::flowlang::rustcmd::guard(&o, &["peer"], || {
        let arg_0: String = o.get_string("peer");
        check(arg_0)
    })
}

pub fn check(peer: String) -> DataObject {
if !valid_peer(&peer) { return reply_err("not a peer id"); }
let mut o = DataObject::new();
match remote(&peer, "hello", DataObject::new()) {
  Ok(m) => {
    let parts: Vec<&str> = m.split(' ').collect();
    if parts.first() != Some(&"calls") {
      o.put_string("state", "not_installed");
    } else {
      o.put_string("state", if parts.get(2) == Some(&"busy") { "busy" } else { "ok" });
      o.put_string("version", parts.get(1).unwrap_or(&""));
    }
  }
  Err(e) => {
    if e.starts_with("error") { o.put_string("state", "error"); o.put_string("detail", &e); }
    else { o.put_string("state", &e); }
  }
}
reply_obj(o)

}
