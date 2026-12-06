# LIFE IN SPACE — automatic cloud sync

This update keeps IndexedDB as the local cache and syncs records with Supabase in the background.

## Install
1. Back up your current project folder.
2. Extract this ZIP and replace the project source files.
3. Keep your existing `.env.local` file (the ZIP includes the configured project values too).
4. Run `npm install` and `npm run dev`.
5. Sign in on each device with the same account.

## Sync behavior
- Checks for changes every 8 seconds while the app is open and visible.
- Syncs again when the device comes back online or the tab becomes visible.
- Transfers journal entries, Future/Void folders and files, including media.
- Uses per-device sync baselines to propagate record deletions after a device has completed its first background sync.
- Keep the app open briefly after making edits to allow the next sync cycle to run.

The app continues to save locally first. If the network is unavailable, the next online sync cycle retries. Simultaneous edits to the same record are resolved using the record's update timestamp; the most recently timestamped version wins.
