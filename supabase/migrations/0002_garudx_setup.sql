-- GarudX: first admin and starting projects. More projects are added from Admin → Projects.
update private.settings set admin_email = 'adarsbhusal40@gmail.com', org_name = 'GarudX' where id = 1;

insert into public.projects (name, color) values
  ('SkyReaper', '#c2412d'),
  ('Hydra', '#2563eb'),
  ('GPS-denied navigation drone', '#16a34a'),
  ('Drone for the Himalayas', '#9333ea'),
  ('STEM kids kit', '#ca8a04'),
  ('STEM ESP kit', '#0891b2')
on conflict (name) do nothing;
