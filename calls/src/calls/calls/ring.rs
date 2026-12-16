use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    ::flowlang::rustcmd::guard(&o, &["id", "kind", "offer", "nn_session"], || {
        let arg_0: String = o.get_string("id");
        let arg_1: String = o.get_string("kind");
        let arg_2: String = o.get_string("offer");
        let arg_3: DataObject = o.get_object("nn_session");
        ring(arg_0, arg_1, arg_2, arg_3)
    })
}

pub fn ring(id: String, kind: String, offer: String, nn_session: DataObject) -> String {
// The body is shared with ring_group (Calls 6 groups): see ring_in in about.
ring_in(&id, &kind, &offer, None, &caller(&nn_session))

}
