use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    ::flowlang::rustcmd::guard(&o, &["id"], || {
        let arg_0: String = o.get_string("id");
        decline(arg_0)
    })
}

pub fn decline(id: String) -> DataObject {
match find(&id) {
  Some(c) if c.dir == "in" && c.state == "ringing" => {
    if finish(&id, "declined") { tell_hangup(&c.peer, &id, "declined"); }
    reply_obj(call_object(&find(&id).unwrap_or(c), false))
  }
  Some(c) => reply_obj(call_object(&c, false)),
  None => reply_err("That call has ended."),
}

}
