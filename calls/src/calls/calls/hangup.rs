use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    ::flowlang::rustcmd::guard(&o, &["id", "reason"], || {
        let arg_0: String = o.get_string("id");
        let arg_1: String = o.get_string("reason");
        hangup(arg_0, arg_1)
    })
}

pub fn hangup(id: String, reason: String) -> DataObject {
let c = match find(&id) { Some(c) => c, None => return reply_err("That call has ended.") };
let r = match reason.as_str() { "cancelled" | "no_answer" | "lost" | "failed" | "hangup" | "device" => reason.clone(), _ => "hangup".to_string() };
if finish(&id, &r) { tell_hangup(&c.peer, &id, &r); }
reply_obj(call_object(&find(&id).unwrap_or(c), false))

}
