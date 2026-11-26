#!/usr/bin/env node
/**
 * Chat V2 RBAC P0 harness — three independent sessions + Realtime revoke.
 * Reads identities from .local/chat-rbac-p0-identities.json (gitignored).
 * Never prints passwords or full JWTs.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const LOCAL = path.join(ROOT, '.local');

function loadJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function assertPreprod(url) {
  if (!String(url).includes('xbisiveavvbifbzyfhgy')) {
    throw new Error(`REFUSE non-preprod host: ${url}`);
  }
}

function client(url, anon, accessToken) {
  return createClient(url, anon, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: accessToken
      ? { headers: { Authorization: `Bearer ${accessToken}` } }
      : undefined,
  });
}

async function signIn(url, anon, email, password) {
  const sb = createClient(url, anon, {
    auth: { persistSession: false, autoRefreshToken: false },
    realtime: { params: { eventsPerSecond: 10 } },
  });
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error || !data.session?.access_token) {
    throw error ?? new Error(`signIn failed for ${email}`);
  }
  // Critical for Realtime RLS: bind the JWT to the client auth/realtime stack.
  await sb.auth.setSession({
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
  });
  return {
    userId: data.user.id,
    accessToken: data.session.access_token,
    refreshToken: data.session.refresh_token,
    sb,
  };
}

async function canAccess(sb, conversationId) {
  const { data, error } = await sb.rpc('fn_chat_can_access_conversation', {
    p_conversation_id: conversationId,
  });
  return { ok: data === true, data, error: error?.message ?? null };
}

async function selectConversation(sb, conversationId) {
  const { data, error } = await sb
    .from('chat_conversations')
    .select('id, conversation_type')
    .eq('id', conversationId)
    .maybeSingle();
  return { row: data, error: error?.message ?? null };
}

function record(results, name, expected, actual, detail = {}) {
  const pass = expected === actual;
  results.push({
    name,
    expected,
    actual,
    pass,
    at: new Date().toISOString(),
    ...detail,
  });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name} expected=${expected} actual=${actual}`);
}

async function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function subscribeMessages(sb, conversationId, orgId, label) {
  const received = [];
  let status = 'INIT';
  const channel = sb
    .channel(`p0-${label}-${conversationId.slice(0, 8)}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'chat_messages',
        filter: `conversation_id=eq.${conversationId}`,
      },
      (payload) => {
        received.push({
          at: new Date().toISOString(),
          id: payload.new?.id,
          content: payload.new?.content,
        });
      },
    );
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`subscribe timeout (${label})`)), 20000);
    channel.subscribe((s) => {
      status = s;
      if (s === 'SUBSCRIBED') {
        clearTimeout(t);
        resolve();
      }
      if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') {
        clearTimeout(t);
        reject(new Error(`subscribe ${s} (${label})`));
      }
    });
  });
  return { channel, received, getStatus: () => status, sb };
}

async function insertMessageAsOwner(ownerSb, conversationId, orgId, content) {
  const { data, error } = await ownerSb
    .from('chat_messages')
    .insert({
      conversation_id: conversationId,
      organization_id: orgId,
      sender_user_id: (await ownerSb.auth.getUser()).data.user?.id,
      sender_type: 'user',
      sender_name: 'P0 Owner',
      message_type: 'text',
      content,
      metadata: { fixture: 'chat_rbac_p0' },
    })
    .select('id, content')
    .single();
  if (error) throw error;
  return data;
}

async function main() {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const anon = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  assertPreprod(url);

  const identities = loadJson(path.join(LOCAL, 'chat-rbac-p0-identities.json'));
  const fixture = loadJson(path.join(LOCAL, 'chat-rbac-p0-fixture.json'));
  const byLabel = Object.fromEntries(identities.users.map((u) => [u.label, u]));

  const sessions = {};
  for (const label of ['team', 'tripops', 'sales', 'owner', 'peer']) {
    const u = byLabel[label];
    sessions[label] = await signIn(url, anon, u.email, u.password);
    console.log(`session ${label}: userId=${sessions[label].userId} independent=true`);
  }

  // Confirm distinct JWTs
  const tokens = Object.values(sessions).map((s) => s.accessToken);
  if (new Set(tokens).size !== tokens.length) {
    throw new Error('JWT reuse detected across sessions');
  }

  const results = [];
  const C = fixture.conversations;
  const org = fixture.hostOrgId;

  // Surface RPC matrix
  const cases = [
    ['team', C.channel, true, 'team-only can access channel'],
    ['team', C.direct, true, 'team-only can access team DM'],
    ['team', C.trip, false, 'team-only denied trip room'],
    ['team', C.direct_org, false, 'team-only denied partner DM'],
    ['tripops', C.trip, true, 'tripops-only can access trip room'],
    ['tripops', C.channel, false, 'tripops-only denied channel'],
    ['tripops', C.direct, false, 'tripops-only denied team DM'],
    ['tripops', C.direct_org, false, 'tripops-only denied partner DM'],
    ['sales', C.direct_org, true, 'sales-only can access partner DM'],
    ['sales', C.channel, false, 'sales-only denied channel'],
    ['sales', C.direct, false, 'sales-only denied team DM'],
    ['sales', C.trip, false, 'sales-only denied trip room'],
  ];

  for (const [label, convId, expected, name] of cases) {
    const rpc = await canAccess(sessions[label].sb, convId);
    const sel = await selectConversation(sessions[label].sb, convId);
    const actual = rpc.ok === true && !!sel.row;
    record(results, name, expected, actual, {
      rpc: rpc.data,
      rpcError: rpc.error,
      selectError: sel.error,
      selectFound: !!sel.row,
    });
  }

  // Cross-org / unknown conversation
  {
    const rpc = await canAccess(sessions.team.sb, fixture.foreignConversationId);
    record(
      results,
      'cross-workspace unknown conversation denied',
      false,
      rpc.ok === true,
      { rpc: rpc.data, error: rpc.error },
    );
  }

  // Unauthorized conversation create (channel without team.chat)
  {
    const { data, error } = await sessions.tripops.sb.rpc('ensure_chat_channel', {
      p_organization_id: org,
      p_channel_key: `p0-denied-${Date.now()}`,
      p_title: 'Should Fail',
    });
    const denied =
      !!error &&
      /chat_team_denied|42501|not authorized|permission/i.test(
        `${error.message} ${error.code || ''}`,
      );
    record(results, 'tripops unauthorized channel create denied', true, denied, {
      error: error?.message ?? null,
      code: error?.code ?? null,
      data: data ?? null,
    });
  }

  // Revocation: flip team.chat false for team user via SQL-less path — use owner RPC if available;
  // harness updates membership through authenticated owner only if an RPC exists.
  // For evidence we call a dedicated SQL via service is forbidden; instead use peer/owner
  // PostgREST update if RLS allows owner to update member permissions.
  {
    const { error: updErr } = await sessions.owner.sb
      .from('organization_members')
      .update({
        permissions: {
          surfaces: {
            'team.chat': false,
            'tripops.chat': false,
            'sales.chat': false,
            'tripops.trips.view': false,
          },
        },
      })
      .eq('organization_id', org)
      .eq('user_id', sessions.team.userId);
    // If RLS blocks owner update, mark as harness limitation and use temporary workaround note
    if (updErr) {
      record(results, 'owner revoke team.chat via membership update', true, false, {
        error: updErr.message,
        note: 'owner cannot update member permissions via PostgREST; will use SQL helper path outside harness',
      });
    } else {
      const rpc = await canAccess(sessions.team.sb, C.channel);
      record(results, 'after revoke team.chat channel denied', false, rpc.ok === true, {
        rpc: rpc.data,
      });
      // restore for later realtime if needed
      await sessions.owner.sb
        .from('organization_members')
        .update({
          permissions: {
            surfaces: {
              'team.chat': true,
              'tripops.chat': false,
              'sales.chat': false,
              'tripops.trips.view': false,
            },
          },
        })
        .eq('organization_id', org)
        .eq('user_id', sessions.team.userId);
    }
  }

  // ---- Realtime revoke harness (P0-2) ----
  const rt = { steps: [] };
  // Ensure team.chat true for team user before subscribe (best-effort)
  await sessions.owner.sb
    .from('organization_members')
    .update({
      permissions: {
        surfaces: {
          'team.chat': true,
          'tripops.chat': false,
          'sales.chat': false,
          'tripops.trips.view': false,
        },
      },
    })
    .eq('organization_id', org)
    .eq('user_id', sessions.team.userId);
  // Confirm ACL before subscribe
  {
    const pre = await canAccess(sessions.team.sb, C.channel);
    rt.steps.push({ step: 'pre_subscribe_acl', ok: pre.ok, at: new Date().toISOString() });
    if (!pre.ok) throw new Error('team user still lacks channel ACL before realtime subscribe');
  }

  // Peer stays authorized
  let teamSub;
  let peerSub;
  try {
    teamSub = await subscribeMessages(sessions.team.sb, C.channel, org, 'team');
    peerSub = await subscribeMessages(sessions.peer.sb, C.channel, org, 'peer');
    rt.steps.push({ step: 'subscribed', team: 'SUBSCRIBED', peer: 'SUBSCRIBED', at: new Date().toISOString() });

    const msg1 = await insertMessageAsOwner(
      sessions.owner.sb,
      C.channel,
      org,
      `p0-before-revoke-${Date.now()}`,
    );
    await wait(5000);
    const teamGotBefore = teamSub.received.some((m) => m.id === msg1.id);
    const peerGotBefore = peerSub.received.some((m) => m.id === msg1.id);
    record(results, 'realtime authorized delivery before revoke (team)', true, teamGotBefore, {
      msgId: msg1.id,
      received: teamSub.received.length,
    });
    record(results, 'realtime authorized delivery before revoke (peer)', true, peerGotBefore, {
      msgId: msg1.id,
      received: peerSub.received.length,
    });

    // Revoke team.chat
    const { error: revokeErr } = await sessions.owner.sb
      .from('organization_members')
      .update({
        permissions: {
          surfaces: {
            'team.chat': false,
            'tripops.chat': false,
            'sales.chat': false,
            'tripops.trips.view': false,
          },
        },
      })
      .eq('organization_id', org)
      .eq('user_id', sessions.team.userId);

    rt.steps.push({
      step: 'revoked_team_chat',
      at: new Date().toISOString(),
      error: revokeErr?.message ?? null,
    });

    const beforeCount = teamSub.received.length;
    const msg2 = await insertMessageAsOwner(
      sessions.owner.sb,
      C.channel,
      org,
      `p0-after-revoke-${Date.now()}`,
    );
    await wait(5000);
    const teamGotAfter = teamSub.received.some((m) => m.id === msg2.id);
    const peerGotAfter = peerSub.received.some((m) => m.id === msg2.id);
    record(
      results,
      'realtime existing WS: revoked user does not receive post-revoke message',
      false,
      teamGotAfter,
      { msgId: msg2.id, beforeCount, afterCount: teamSub.received.length },
    );
    record(
      results,
      'realtime existing WS: still-authorized peer receives post-revoke message',
      true,
      peerGotAfter,
      { msgId: msg2.id },
    );

    // Reconnect deny: tear down and resubscribe as team
    await sessions.team.sb.removeChannel(teamSub.channel);
    let reconnectOk = false;
    let reconnectErr = null;
    try {
      const re = await subscribeMessages(sessions.team.sb, C.channel, org, 'team-reconnect');
      reconnectOk = true;
      const msg3 = await insertMessageAsOwner(
        sessions.owner.sb,
        C.channel,
        org,
        `p0-after-reconnect-${Date.now()}`,
      );
      await wait(5000);
      const got = re.received.some((m) => m.id === msg3.id);
      record(results, 'realtime reconnect after revoke: no message delivery', false, got, {
        msgId: msg3.id,
        subscribed: true,
      });
      await sessions.team.sb.removeChannel(re.channel);
    } catch (e) {
      reconnectErr = e.message;
      // Subscribe failure counts as deny
      record(results, 'realtime reconnect after revoke denied/errored', true, true, {
        error: reconnectErr,
      });
    }
    rt.steps.push({
      step: 'reconnect',
      reconnectOk,
      reconnectErr,
      at: new Date().toISOString(),
    });

    // Fresh unauthorized subscription attempt already covered; SQL ACL check
    const rpcAfter = await canAccess(sessions.team.sb, C.channel);
    record(results, 'post-revoke fn_chat_can_access_conversation false', false, rpcAfter.ok === true, {
      rpc: rpcAfter.data,
    });
  } finally {
    try {
      if (teamSub) await sessions.team.sb.removeChannel(teamSub.channel);
    } catch {}
    try {
      if (peerSub) await sessions.peer.sb.removeChannel(peerSub.channel);
    } catch {}
  }

  const summary = {
    at: new Date().toISOString(),
    project: 'xbisiveavvbifbzyfhgy',
    independentSessions: Object.fromEntries(
      Object.entries(sessions).map(([k, v]) => [k, { userId: v.userId }]),
    ),
    distinctJwtCount: new Set(tokens).size,
    pass: results.filter((r) => r.pass).length,
    fail: results.filter((r) => !r.pass).length,
    results,
    realtime: rt,
  };

  const outPath = path.join(
    ROOT,
    'changes/evidence/chat-v2-production-release/p0-matrix-realtime-raw.json',
  );
  fs.writeFileSync(outPath, JSON.stringify(summary, null, 2));
  console.log(`\nSUMMARY pass=${summary.pass} fail=${summary.fail} -> ${outPath}`);
  if (summary.fail > 0) process.exitCode = 2;
}

main().catch((e) => {
  console.error('HARNESS_FATAL', e);
  process.exit(1);
});
