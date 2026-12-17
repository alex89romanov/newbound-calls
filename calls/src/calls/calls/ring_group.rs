use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    ::flowlang::rustcmd::guard(&o, &["id", "kind", "offer", "room", "nn_session"], || {
        let arg_0: String = o.get_string("id");
        let arg_1: String = o.get_string("kind");
        let arg_2: String = o.get_string("offer");
        let arg_3: DataObject = o.get_object("room");
        let arg_4: DataObject = o.get_object("nn_session");
        ring_group(arg_0, arg_1, arg_2, arg_3, arg_4)
    })
}

pub fn ring_group(id: String, kind: String, offer: String, room: DataObject, nn_session: DataObject) -> String {

// DOOR (Calls 6): a ring into a group call. Like `ring`, plus `room`:
// {room, host, members: [{id, name, v}]} as the caller sees it. The caller is
// always the connection; it must be in the room it rings us into.
let peer = caller(&nn_session);
let rid = room.try_get_string("room").unwrap_or_default();
let host = room.try_get_string("host").unwrap_or_default();
if !valid_id(&rid) || !valid_peer(&host) { panic!("bad call"); }
let members = match room.try_get_array("members") {
  Ok(a) => match parse_members(&Data::DArray(a.data_ref)) { Ok(m) => m, Err(e) => panic!("bad call: {}", e) },
  Err(_) => panic!("bad call"),
};
if host != peer && !members.iter().any(|m| m.id == peer) { panic!("bad call"); }
let meta = group_object(&rid, &host, &members).to_string();
ring_in(&id, &kind, &offer, Some((rid, meta)), &peer)

}
