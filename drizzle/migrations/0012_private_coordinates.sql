-- Release after all public readers have switched to approximate coordinates.
revoke select (latitude, longitude) on public.properties from anon;
