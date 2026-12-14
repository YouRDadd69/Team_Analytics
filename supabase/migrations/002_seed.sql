-- FTD Analytics — STARTER DATA (safe to run more than once).
-- Optional convenience only: names are fully editable later in the app (Settings).
-- Run AFTER 001_schema.sql.

insert into players (display_name, slug, is_tryout) values
  ('Deathcore','deathcore',false),('Wish','wish',false),('Eqnox','eqnox',false),
  ('DemiGod','demigod',false),('Porag','porag',false),('StatisQ','statisq',false),
  ('Tomato','tomato',true)
on conflict (slug) do nothing;

insert into player_aliases (player_id, alias)
select p.id, a.alias
from (values
  ('tomato','XEsTOMATOnubbb'),
  ('deathcore','XEsDeathCore'),
  ('eqnox','EQnoxx'),
  ('eqnox','EQuinoXx'),
  ('demigod','SHesDEMIGod'),
  ('wish','XEsWiShn5')
) as a(slug, alias)
join players p on p.slug = a.slug
on conflict (alias) do nothing;

-- END OF FILE
