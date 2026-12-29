-- Profiles were readable by anyone, signed in or not, and full_name often holds
-- the person's email address. From now on people can only read their own row.
-- The server uses the admin key, so shop searches keep working.
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public profiles are viewable by everyone." ON public.profiles;
DROP POLICY IF EXISTS "Users can view own profile." ON public.profiles;
CREATE POLICY "Users can view own profile." ON public.profiles
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = id);

-- Clear out email addresses the app used to store as names.
UPDATE public.profiles SET full_name = 'PartFinder User' WHERE full_name LIKE '%@%';
