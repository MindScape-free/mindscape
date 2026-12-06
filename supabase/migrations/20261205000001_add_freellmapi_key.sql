-- Add freellmapi_api_key and freellmapi_base_url columns to user_settings table
ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS freellmapi_api_key TEXT;
ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS freellmapi_base_url TEXT;
