-- Create user role enum
CREATE TYPE public.user_role AS ENUM ('admin', 'user');

-- Create profiles table extending auth.users
CREATE TABLE public.profiles (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE UNIQUE,
  username TEXT NOT NULL UNIQUE,
  role user_role NOT NULL DEFAULT 'user',
  admin_unique_number TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Create tasks table
CREATE TABLE public.tasks (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  task_name TEXT NOT NULL,
  assigned_to UUID NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  assigned_by UUID NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  deadline DATE NOT NULL,
  is_finished BOOLEAN NOT NULL DEFAULT false,
  evidence_text TEXT,
  evidence_files TEXT[],
  is_admin_seen BOOLEAN NOT NULL DEFAULT false,
  admin_remark TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable Row Level Security
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;

-- Create storage bucket for task evidence
INSERT INTO storage.buckets (id, name, public) VALUES ('task-evidence', 'task-evidence', false);

-- Profiles RLS policies
CREATE POLICY "Users can view their own profile" 
ON public.profiles 
FOR SELECT 
USING (auth.uid() = user_id);

CREATE POLICY "Users can update their own profile" 
ON public.profiles 
FOR UPDATE 
USING (auth.uid() = user_id);

CREATE POLICY "Admins can view users with their unique number" 
ON public.profiles 
FOR SELECT 
USING (
  EXISTS (
    SELECT 1 FROM public.profiles admin_profile 
    WHERE admin_profile.user_id = auth.uid() 
    AND admin_profile.role = 'admin' 
    AND admin_profile.admin_unique_number = profiles.admin_unique_number
  )
);

-- Tasks RLS policies
CREATE POLICY "Users can view their assigned tasks" 
ON public.tasks 
FOR SELECT 
USING (auth.uid() = assigned_to);

CREATE POLICY "Admins can view tasks they assigned" 
ON public.tasks 
FOR SELECT 
USING (auth.uid() = assigned_by);

CREATE POLICY "Admins can create tasks" 
ON public.tasks 
FOR INSERT 
WITH CHECK (auth.uid() = assigned_by);

CREATE POLICY "Users can update their own tasks" 
ON public.tasks 
FOR UPDATE 
USING (auth.uid() = assigned_to);

CREATE POLICY "Admins can update tasks they assigned" 
ON public.tasks 
FOR UPDATE 
USING (auth.uid() = assigned_by);

-- Storage policies for task evidence
CREATE POLICY "Users can upload their task evidence" 
ON storage.objects 
FOR INSERT 
WITH CHECK (
  bucket_id = 'task-evidence' AND 
  auth.uid()::text = (storage.foldername(name))[1]
);

CREATE POLICY "Users can view their task evidence" 
ON storage.objects 
FOR SELECT 
USING (
  bucket_id = 'task-evidence' AND 
  auth.uid()::text = (storage.foldername(name))[1]
);

CREATE POLICY "Admins can view task evidence from their users" 
ON storage.objects 
FOR SELECT 
USING (
  bucket_id = 'task-evidence' AND 
  EXISTS (
    SELECT 1 FROM public.profiles admin_profile, public.profiles user_profile
    WHERE admin_profile.user_id = auth.uid() 
    AND admin_profile.role = 'admin'
    AND user_profile.user_id::text = (storage.foldername(name))[1]
    AND admin_profile.admin_unique_number = user_profile.admin_unique_number
  )
);

-- Function to update timestamps
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

-- Triggers for automatic timestamp updates
CREATE TRIGGER update_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_tasks_updated_at
  BEFORE UPDATE ON public.tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Function to handle new user registration
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (user_id, username, role, admin_unique_number)
  VALUES (
    NEW.id,
    NEW.raw_user_meta_data ->> 'username',
    (NEW.raw_user_meta_data ->> 'role')::user_role,
    NEW.raw_user_meta_data ->> 'admin_unique_number'
  );
  RETURN NEW;
END;
$$;

-- Trigger to create profile on user signup
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Enable realtime for tasks
ALTER TABLE public.tasks REPLICA IDENTITY FULL;
ALTER PUBLICATION supabase_realtime ADD TABLE public.tasks;