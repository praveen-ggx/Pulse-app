/**
 * Prod edge_logs (2026-12-01): 400s on
 *   POST /storage/v1/object/sign/{userprofiles,avatars}/https://lh3.googleusercontent.com/...
 * Google OAuth avatar URLs were treated as storage keys and signed in both buckets.
 */
const signCalls: Array<{ bucket: string; path: string }> = [];

jest.mock('@/lib/supabase', () => ({
  supabase: () => ({
    storage: {
      from: (bucket: string) => ({
        createSignedUrl: async (path: string) => {
          signCalls.push({ bucket, path });
          return { data: { signedUrl: `https://sb.test/sign/${bucket}/${path}?token=t` }, error: null };
        },
        getPublicUrl: (path: string) => ({ data: { publicUrl: `https://sb.test/public/${bucket}/${path}` } }),
        list: async () => ({ data: [], error: null }),
      }),
    },
  }),
}));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({}) }));
jest.mock('@/contexts/DriverAvatarContext', () => ({ useDriverAvatar: () => ({}) }));
jest.mock('@/constants/DriverLevels', () => ({ getAvatarUriForSeed: () => null }));
jest.mock('@/constants/UserAvatars', () => ({ getUser2DAvatarUriForSeed: () => null }));
jest.mock('expo-file-system', () => ({ File: class {} }));
jest.mock('expo-document-picker', () => ({}));
jest.mock('expo-image-manipulator', () => ({}));
jest.mock('expo-image-picker', () => ({}));

import { getSignedAvatarUrl } from '@/lib/avatarUpload';

beforeEach(() => {
  signCalls.length = 0;
});

describe('getSignedAvatarUrl with full URLs', () => {
  it('returns an external (Google) avatar URL as-is without signing', async () => {
    const google = 'https://lh3.googleusercontent.com/a/ACg8ocTest=s96-c';
    await expect(getSignedAvatarUrl(google)).resolves.toBe(google);
    expect(signCalls).toEqual([]);
  });

  it('signs the object path of our own avatar-bucket URL', async () => {
    const url = 'https://x.supabase.co/storage/v1/object/public/userprofiles/user-1/avatar.jpg';
    const out = await getSignedAvatarUrl(url);
    expect(signCalls).toEqual([{ bucket: 'userprofiles', path: 'user-1/avatar.jpg' }]);
    expect(out).toContain('/sign/userprofiles/user-1/avatar.jpg');
  });

  it('still signs plain storage paths', async () => {
    await getSignedAvatarUrl('user-2/avatar.png');
    expect(signCalls).toEqual([{ bucket: 'userprofiles', path: 'user-2/avatar.png' }]);
  });
});
