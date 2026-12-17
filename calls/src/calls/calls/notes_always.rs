use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    ::flowlang::rustcmd::guard(&o, &["peer", "on"], || {
        let arg_0: String = o.get_string("peer");
        let arg_1: bool = o.get_boolean("on");
        notes_always(arg_0, arg_1)
    })
}

pub fn notes_always(peer: String, on: bool) -> DataObject {
if !valid_peer(&peer) { return reply_err("not a peer id"); }
reply_obj(put_notes_always(&peer, on))

}
