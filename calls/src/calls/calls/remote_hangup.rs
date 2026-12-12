use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    ::flowlang::rustcmd::guard(&o, &["id", "reason", "nn_session"], || {
        let arg_0: String = o.get_string("id");
        let arg_1: String = o.get_string("reason");
        let arg_2: DataObject = o.get_object("nn_session");
        remote_hangup(arg_0, arg_1, arg_2)
    })
}

pub fn remote_hangup(id: String, reason: String, nn_session: DataObject) -> String {
let peer = caller(&nn_session);
if let Some(c) = find(&id) {
  if c.peer == peer {
    let r = match reason.as_str() { "declined" | "busy" | "no_answer" | "cancelled" | "lost" | "failed" | "hangup" | "device" | "glare" => reason.clone(), _ => "hangup".to_string() };
    finish(&id, &r);
  }
}
"OK".to_string()

}
