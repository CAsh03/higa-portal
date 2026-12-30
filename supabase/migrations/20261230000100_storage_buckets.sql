-- Private file storage for drafts, contracts and brand logos.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
('creator-uploads','creator-uploads',false,52428800,null),
('documents','documents',false,52428800,array['application/pdf','image/*','text/plain','application/vnd.openxmlformats-officedocument.wordprocessingml.document']),
('brand-assets','brand-assets',false,5242880,array['image/png','image/jpeg','image/webp','image/svg+xml'])
on conflict (id) do nothing;
