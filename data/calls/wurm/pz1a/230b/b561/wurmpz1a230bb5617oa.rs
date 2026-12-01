let _peer = caller(&nn_session);
start_reaper();
format!("calls {} {}", VERSION, if busy("") { "busy" } else { "idle" })
