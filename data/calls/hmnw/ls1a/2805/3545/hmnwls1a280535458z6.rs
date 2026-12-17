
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
