use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    ::flowlang::rustcmd::guard(&o, &["id"], || {
        let arg_0: String = o.get_string("id");
        state(arg_0)
    })
}

pub fn state(id: String) -> DataObject {
// The page polls this during a call: it is how the server knows the page is still there.
match update(&id, |c| { c.seen = time(); }) { Some(c) => reply_obj(call_object(&c, true)), None => reply_err("That call has ended.") }

}
