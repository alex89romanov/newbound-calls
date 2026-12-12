use ndata::dataobject::DataObject;
use ndata::data::Data;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    ::flowlang::rustcmd::guard(&o, &["key", "value"], || {
        let arg_0: String = o.get_string("key");
        let arg_1: Data = o.get_property("value");
        set_setting(arg_0, arg_1)
    })
}

pub fn set_setting(key: String, value: Data) -> DataObject {
if key != "save_chat" && key != "ring_sound" { return reply_err("unknown setting"); }
reply_obj(put_setting(&key, flag(&value)))

}
