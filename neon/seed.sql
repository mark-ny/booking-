insert into venue.venues(id,slug,name,location,description,contact,photos,instructions,published) values
('10000000-0000-4000-8000-000000000001','reeds-house','Reeds House — Demo','Kisumu, Kenya','Fictional demonstration venue. Use test details only; do not send money or personal information.','events@reedshouse.example',array['/media/reception.webp','/media/tables.webp'],'TEST ONLY · No paybill or till is connected. Use fictitious references for rehearsal. Never transfer money.',true);
insert into venue.spaces(id,venue_id,name,capacity) values ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','The Garden Room',120);
insert into venue.packages(venue_id,name,description,price) values
('10000000-0000-4000-8000-000000000001','Garden gathering','Exclusive room hire for your gathering.',3500000),
('10000000-0000-4000-8000-000000000001','Celebration dinner','Room hire with dining tables, chairs and place settings.',6500000);
