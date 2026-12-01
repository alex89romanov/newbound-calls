edit_history(|rows| rows.clear());
fire_event("calls", "HISTORY", DataObject::new());
reply_ok(Data::DNull)
