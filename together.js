'use strict';
/* LoveBooth together: question of the day, time capsules, reactions and comments, the
   long-distance booth, install + reminders, and the monthly recap.
   Loads after app.js and uses its helpers ($, toast, renderStrip, shotData, ...).
   Tables and privacy rules live in supabase-together.sql. */
(() => {
  const cloud = window.LoveCloud, client = cloud?.client;
  const NEEDS_SPACE = 'Join or create your private space in the Scrapbook first.';
  const NEEDS_SETUP = 'This part needs a one-time database update (supabase-together.sql in the README). Everything else keeps working.';
  const DAY = 86400000;
  const state = { ready:null, capsules:[], reactions:[], comments:[], answers:[], others:0, day:'' };
  let snapshot = '', loadSerial = 0, live = null, liveSpace = null;

  const make = (tag, className, text) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  };
  const say = (id, text) => safeText($(id), text);
  const myId = () => cloud?.user?.id;
  const longDate = date => new Date(date).toLocaleDateString('en-US', { month:'long', day:'numeric', year:'numeric' });
  const dayDate = day => longDate(`${day}T12:00:00`);
  const dayBefore = day => new Date(Date.parse(`${day}T12:00:00Z`) - DAY).toISOString().slice(0, 10);
  /* Supabase reports problems in the result instead of throwing. */
  async function run(request) {
    const { data, error } = await request;
    if (error) throw new Error(error.message || 'Something went wrong. Please try again.');
    return data;
  }
  function canUse() {
    if (!cloud?.space) { toast(NEEDS_SPACE); return false; }
    if (state.ready === false) { toast(NEEDS_SETUP); return false; }
    if (!state.ready) { toast('Still loading your space. Try again in a moment.'); load(); return false; }
    return true;
  }
  $$('[data-dialog-close]').forEach(button => button.addEventListener('click', () => button.closest('dialog').close()));

  /* ---------- who is holding this phone ---------- */
  /* Devices are anonymous to the database, so each one is told once whose it is. */
  const nameKey = () => `lovebooth-me-${cloud.space.id}`;
  const myName = () => cloud?.space ? store.get(nameKey()) || '' : '';
  let nameWaiting = null;
  function askName() {
    return new Promise(resolve => {
      nameWaiting = resolve;
      const names = [...new Set([cloud.settings?.her_name, cloud.settings?.your_name].map(name => String(name || '').trim()).filter(Boolean))];
      $('#whoNames').replaceChildren(...names.map(name => {
        const button = make('button', 'btn btn-light', name); button.type = 'button';
        button.addEventListener('click', () => pickName(name));
        return button;
      }));
      $('#whoInput').value = '';
      $('#whoDialog').showModal();
    });
  }
  const whoAmI = async () => myName() || askName();
  function pickName(name) {
    store.set(nameKey(), name);
    const done = nameWaiting; nameWaiting = null;
    $('#whoDialog').close(); done?.(name); render();
  }
  $('#whoForm').addEventListener('submit', event => {
    event.preventDefault();
    const name = $('#whoInput').value.trim().slice(0, 40);
    if (name) pickName(name);
  });
  $('#whoDialog').addEventListener('close', () => { nameWaiting?.(''); nameWaiting = null; });

  /* ---------- loading and live updates ---------- */
  async function load() {
    const serial = ++loadSerial, space = cloud?.space?.id;
    if (!space) return;
    const day = manilaDay(new Date());
    const from = (table, columns) => client.from(table).select(columns).eq('space_id', space);
    let results;
    try {
      results = await Promise.all([
        from('lb_capsules', 'id,author_id,author_name,title,color,opens_at').order('opens_at').limit(200),
        from('lb_reactions', 'memory_id,user_id,kind').order('created_at', { ascending:false }).limit(1000),
        from('lb_comments', 'id,memory_id,user_id,author_name,body,created_at').order('created_at', { ascending:false }).limit(1000),
        from('lb_answers', 'user_id,author_name,question,body').eq('day', day).order('created_at'),
        client.rpc('lb_others_answered', { p_space:space, p_day:day })
      ]);
    } catch (error) { console.warn('Could not load shared extras:', error); return; }
    if (serial !== loadSerial || cloud.space?.id !== space) return;
    const failed = results.find(result => result.error)?.error;
    if (failed) {
      if (['PGRST205', 'PGRST202', '42P01', '42883'].includes(failed.code)) state.ready = false;
      else console.warn('Could not load shared extras:', failed.message);
      render(); return;
    }
    const [capsules, reactions, comments, answers, others] = results.map(result => result.data);
    const next = JSON.stringify([results.map(result => result.data), day, space]);
    if (next === snapshot) return;
    snapshot = next;
    Object.assign(state, { ready:true, capsules, reactions, comments:comments.reverse(), answers, others:others || 0, day });
    listen(space); render();
  }
  function listen(space) {
    if (liveSpace === space) return;
    if (live) client.removeChannel(live);
    liveSpace = space; live = client.channel(`lb-live-${space}`);
    for (const table of ['lb_capsules', 'lb_reactions', 'lb_comments', 'lb_answers'])
      live.on('postgres_changes', { event:'INSERT', schema:'public', table, filter:`space_id=eq.${space}` }, () => load());
    live.subscribe();
  }
  window.addEventListener('lovecloud:session', () => {
    snapshot = ''; loadSerial++;
    Object.assign(state, { ready:null, capsules:[], reactions:[], comments:[], answers:[], others:0, day:'' });
    $('#dailyPast').open = false;
    leaveFar();
    if (!cloud.space && live) { client.removeChannel(live); live = null; liveSpace = null; }
    render(); load(); refreshReminder();
  });
  // Removals and hidden answers do not arrive live, so catch up when the page is looked at.
  const quietLoad = () => { if (cloud?.space && !document.hidden) load(); };
  document.addEventListener('visibilitychange', quietLoad);
  setInterval(quietLoad, 60000);
  function render() { renderDaily(); renderCapsules(); renderTalk(); renderFar(); }

  /* ---------- question of the day ---------- */
  const QUESTIONS = [
    'What tiny thing made you smile today?', 'Which photo of us would you put on a billboard?', 'What song sounds like us this week?',
    'If we had one free day tomorrow, how would we spend it?', 'What did you think when you first saw me?', 'What food should we never stop sharing?',
    'What is a habit of mine you secretly love?', 'Where should our next trip be?', 'What made you feel cared for lately?',
    'Which day with me would you repeat?', 'What would our cartoon be called?', 'What are you proud of this week?',
    'What do you want more of from me?', 'Which smell reminds you of us?', 'What is our funniest memory?',
    'What should we learn together?', 'What little thing do you miss when we are apart?', 'If we had a cafe, what would be on the menu?',
    'What did I do recently that you never thanked me for?', 'Which movie scene feels like us?', 'What was the best part of your day?',
    'What animal would each of us be?', 'What is one promise you want us to keep?', 'What nickname suits me best?',
    'What is something new you noticed about me?', 'What would you put in a box for us to open in ten years?', 'What makes a perfect lazy Sunday?',
    'What was your happiest moment this month?', 'What should we eat on our next date?', 'What are you worried about that I can help with?',
    'What do you brag about when you talk about me?', 'Which place feels like ours?', 'What would you do with me if money did not matter?',
    'What was the hardest day we got through together?', 'What is a small rule our home should have?', 'What is your favourite message I ever sent?',
    'What game would you beat me at?', 'What outfit of mine is your favourite?', 'What do we do better than other pairs?',
    'What dream of yours should I know about?', 'What always makes you laugh, even on a bad day?', 'What tradition should we start?',
    'What is the kindest thing someone did for you lately?', 'What would our first pet be called?', 'What did you almost tell me but did not?',
    'What do you want to remember about this year?', 'What three words describe us?', 'What is the best gift you ever got?',
    'What did you find beautiful today?', 'When do you feel closest to me?', 'What should we do before the year ends?',
    'What was your favourite thing as a child?', 'What superpower would help us most?', 'What would you cook to cheer me up?',
    'What are you looking forward to?', 'What did we get wrong at first that is funny now?', 'What would you like to hear from me today?',
    'What is your favourite way to be hugged?', 'What part of the future with me excites you?', 'What are you grateful for tonight?'
  ];
  const questionFor = day => QUESTIONS[Math.floor(Date.parse(`${day}T00:00:00Z`) / DAY) % QUESTIONS.length];
  function answerNote(answer) {
    const note = make('figure', 'answer-note');
    note.append(make('blockquote', '', answer.body), make('figcaption', '', answer.user_id === myId() ? `${answer.author_name} (you)` : answer.author_name));
    return note;
  }
  function renderDaily() {
    const day = manilaDay(new Date()), today = state.day === day;
    const mine = today && state.answers.find(answer => answer.user_id === myId());
    say('#dailyQuestion', mine?.question || questionFor(day));
    $('#dailyForm').hidden = !state.ready || Boolean(mine);
    $('#dailyPast').hidden = !state.ready;
    const notes = mine ? state.answers.map(answerNote) : [];
    if (today && state.ready && (mine ? !state.others : state.others)) {
      const sealed = make('div', 'answer-note is-sealed');
      const art = make('i'); art.dataset.sticker = 'envelope'; art.setAttribute('aria-hidden', 'true');
      const others = state.others === 1 ? 'An answer is waiting for you.' : `${state.others} answers are waiting for you.`;
      sealed.append(art, make('span', '', mine ? 'Yours is sealed. The other side opens once they answer too.' : others));
      notes.push(sealed);
    }
    $('#dailyAnswers').replaceChildren(...notes); LoveStickers.paint($('#dailyAnswers'));
    say('#dailyStatus', !cloud?.space ? `${NEEDS_SPACE} Then you can both answer.` : state.ready === false ? NEEDS_SETUP :
      !state.ready ? 'Opening today’s answers…' : mine ? 'A new question arrives at midnight, Manila time.' : 'You see each other’s answers only after you both write one. No changing it later!');
  }
  $('#dailyForm').addEventListener('submit', async event => {
    event.preventDefault();
    const body = $('#dailyAnswer').value.trim();
    if (!body || !canUse()) return;
    const name = await whoAmI(); if (!name) return;
    const button = $('#dailyForm button'), day = manilaDay(new Date()); button.disabled = true;
    try {
      await run(client.from('lb_answers').insert({ space_id:cloud.space.id, day, author_name:name, question:questionFor(day), body }));
      $('#dailyAnswer').value = ''; sound('paper');
      await load();
      if (state.others) window.dispatchEvent(new CustomEvent('lovebooth:celebrate', { detail:{ kind:'answer' } }));
    } catch (error) { toast(`Your answer was not saved: ${error.message}`); }
    finally { button.disabled = false; }
  });
  $('#dailyPast').addEventListener('toggle', async () => {
    if (!$('#dailyPast').open || !cloud?.space) return;
    const list = $('#dailyPastList'), space = cloud.space.id; list.textContent = 'Looking back…';
    try {
      const rows = await run(client.from('lb_answers').select('day,user_id,author_name,question,body').eq('space_id', space).lt('day', manilaDay(new Date())).order('day', { ascending:false }).limit(60));
      if (cloud.space?.id !== space) return;
      list.replaceChildren(...groupAnswers(rows).map(([day, answers]) => {
        const box = make('div', 'past-day');
        box.append(make('span', 'past-date', dayDate(day)), make('h3', '', answers[0].question), ...answers.map(answerNote));
        return box;
      }));
      if (!rows.length) list.textContent = 'Nothing here yet. Your answers show up the day after you write them.';
    } catch (error) { list.textContent = `Could not load past answers: ${error.message}`; }
  });
  function groupAnswers(rows) {
    const days = new Map();
    rows.forEach(row => days.set(row.day, [...(days.get(row.day) || []), row]));
    return [...days];
  }

  /* ---------- time capsules ---------- */
  const openedKey = 'lovebooth-capsules-opened';
  const opened = new Set((() => { try { return JSON.parse(store.get(openedKey)) || []; } catch { return []; } })());
  let capsuleTimer = null;
  function timeLeft(date) {
    const ms = Date.parse(date) - Date.now(), plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
    if (ms > DAY) return plural(Math.ceil(ms / DAY), 'day');
    return ms > 3600000 ? plural(Math.ceil(ms / 3600000), 'hour') : plural(Math.max(1, Math.ceil(ms / 60000)), 'minute');
  }
  function renderCapsules() {
    clearTimeout(capsuleTimer);
    say('#capsuleStatus', !cloud?.space ? NEEDS_SPACE : state.ready === false ? NEEDS_SETUP : !state.ready ? 'Looking for sealed letters…' :
      state.capsules.length ? '' : 'No capsules yet. Write something for your next anniversary, or for a random Tuesday.');
    $('#capsuleGrid').replaceChildren(...state.capsules.map(capsule => {
      const open = Date.parse(capsule.opens_at) <= Date.now(), mine = capsule.author_id === myId();
      const card = make('button', `capsule letter-${capsule.color}${open ? ' is-open' : ''}${open && !opened.has(capsule.id) ? ' is-new' : ''}`); card.type = 'button';
      const seal = make('i', 'capsule-seal'); seal.dataset.sticker = open ? 'envelope' : 'heart'; seal.setAttribute('aria-hidden', 'true');
      card.append(seal, make('strong', '', capsule.title), make('span', '', `From ${capsule.author_name}`),
        make('span', 'capsule-when', open ? (opened.has(capsule.id) ? `Opened ${longDate(capsule.opens_at)}` : 'Ready to open!') : `Opens in ${timeLeft(capsule.opens_at)}`));
      card.addEventListener('click', () => openCapsule(capsule, open, mine, card));
      return card;
    }));
    LoveStickers.paint($('#capsuleGrid'));
    const next = Math.min(...state.capsules.map(capsule => Date.parse(capsule.opens_at) - Date.now()).filter(ms => ms > 0));
    if (next < DAY) capsuleTimer = setTimeout(renderCapsules, Math.min(next + 1000, 60000));
  }
  async function openCapsule(capsule, open, mine, card) {
    if (!open && !mine) {
      card.classList.remove('is-shaking'); void card.offsetWidth; card.classList.add('is-shaking');
      toast(`No peeking! This opens ${new Date(capsule.opens_at).toLocaleString('en-US', { dateStyle:'long', timeStyle:'short' })}.`); return;
    }
    card.disabled = true;
    try {
      const { body } = await run(client.from('lb_capsule_bodies').select('body').eq('capsule_id', capsule.id).single());
      say('#dialogTitle', capsule.title); say('#dialogBody', body); say('#dialogSignature', `Always, ${capsule.author_name} ♡`);
      $('.letter-paper .dialog-icon').textContent = open ? '💌' : '🔒';
      const remove = $('#capsuleRemove'); remove.hidden = !mine; remove.dataset.id = capsule.id;
      $('#letterDialog').className = `letter-dialog letter-${capsule.color}`;
      $('#letterDialog').showModal(); $('.letter-paper').scrollTop = 0; sound('paper');
      if (open && !opened.has(capsule.id)) { opened.add(capsule.id); store.set(openedKey, JSON.stringify([...opened].slice(-300))); renderCapsules(); }
    } catch (error) { toast(`Could not open it: ${error.message}`); }
    finally { card.disabled = false; }
  }
  $('#letterDialog').addEventListener('close', () => { $('#capsuleRemove').hidden = true; });
  $('#capsuleRemove').addEventListener('click', async () => {
    if (!confirm('Remove this time capsule for both of you? This cannot be undone.')) return;
    try { await run(client.from('lb_capsules').delete().eq('id', $('#capsuleRemove').dataset.id)); $('#letterDialog').close(); toast('Time capsule removed.'); await load(); }
    catch (error) { toast(`Could not remove it: ${error.message}`); }
  });
  const pad = n => String(n).padStart(2, '0');
  const fieldDate = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  $('#capsuleNew').addEventListener('click', async () => {
    if (!canUse() || !await whoAmI()) return;
    const now = new Date(), anniversary = cloud.settings?.booth_preferences?.anniversary;
    const chips = [['In a month', new Date(now.getFullYear(), now.getMonth() + 1, now.getDate())], ['New Year', new Date(now.getFullYear() + 1, 0, 1)]];
    if (/^\d{4}-\d\d-\d\d$/.test(anniversary || '')) {
      const [, month, day] = anniversary.split('-').map(Number), next = new Date(now.getFullYear(), month - 1, day);
      if (next <= now) next.setFullYear(next.getFullYear() + 1);
      chips.unshift(['Our anniversary', next]);
    }
    $('#capsuleDates').replaceChildren(...chips.map(([label, date]) => {
      const button = make('button', 'chip', label); button.type = 'button';
      button.addEventListener('click', () => { $('#capsuleOpens').value = fieldDate(date); });
      return button;
    }));
    $('#capsuleOpens').min = fieldDate(new Date(Date.now() + 60000));
    say('#capsuleFormStatus', ''); $('#capsuleDialog').showModal();
  });
  $('#capsuleForm').addEventListener('submit', async event => {
    event.preventDefault();
    const opens = new Date($('#capsuleOpens').value), button = $('#capsuleForm button[type=submit]');
    if (!(opens > new Date())) { say('#capsuleFormStatus', 'Pick a moment in the future.'); return; }
    button.disabled = true;
    try {
      await run(client.rpc('lb_add_capsule', { p_space:cloud.space.id, p_author:myName(), p_title:$('#capsuleTitle').value.trim(), p_body:$('#capsuleBody').value.trim(),
        p_color:$('#capsuleForm input[name=capsuleColor]:checked').value, p_opens:opens.toISOString() }));
      $('#capsuleForm').reset(); $('#capsuleDialog').close(); sound('win'); toast(`Sealed until ${longDate(opens)}. ♡`); await load();
    } catch (error) { say('#capsuleFormStatus', `Not sealed yet: ${error.message}`); }
    finally { button.disabled = false; }
  });

  /* ---------- reactions and comments ---------- */
  const KINDS = { heart:'Love it', smile:'So cute', flame:'Wow', flower:'Sweet' };
  let talkId = null;
  const reactionsOf = (id, kind) => state.reactions.filter(item => item.memory_id === id && (!kind || item.kind === kind));
  const isMine = (id, kind) => state.reactions.some(item => item.memory_id === id && item.kind === kind && item.user_id === myId());
  const plainCount = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  function renderTalk() {
    // The old heart only lived on one device. It stays until shared reactions are available.
    document.body.classList.toggle('has-talk', state.ready === true);
    if (state.ready) $$('.memory-card').forEach(card => {
      const id = card.dataset.id; if (!id) return;
      let row = $('.memory-talk', card);
      if (!row) {
        row = make('div', 'memory-talk');
        const heart = make('button', 'talk-button'), chat = make('button', 'talk-button talk-chat'); heart.type = chat.type = 'button';
        heart.innerHTML = LoveStickers.svg('heart'); heart.append(make('span'));
        heart.addEventListener('click', () => toggleReaction(id, 'heart'));
        chat.addEventListener('click', () => $('img', card)?.click());
        row.append(heart, chat); card.append(row);
      }
      const [heart, chat] = row.children, total = reactionsOf(id).length, comments = state.comments.filter(item => item.memory_id === id).length;
      heart.setAttribute('aria-pressed', String(isMine(id, 'heart')));
      heart.setAttribute('aria-label', `Love it. ${plainCount(total, 'reaction')} so far`);
      $('span', heart).textContent = total || '';
      chat.textContent = comments ? plainCount(comments, 'comment') : 'Comment';
    });
    renderPhotoTalk();
  }
  window.addEventListener('lovecloud:updated', renderTalk);
  async function toggleReaction(id, kind) {
    if (!canUse()) return;
    const on = isMine(id, kind), mine = item => item.memory_id === id && item.kind === kind && item.user_id === myId();
    // Show it at once; put it back if the save fails.
    state.reactions = on ? state.reactions.filter(item => !mine(item)) : [...state.reactions, { memory_id:id, kind, user_id:myId() }];
    renderTalk(); if (!on) sound('tap');
    try {
      const table = client.from('lb_reactions');
      await run(on ? table.delete().eq('memory_id', id).eq('kind', kind).eq('user_id', myId()) : table.insert({ memory_id:id, space_id:cloud.space.id, kind }));
    } catch (error) { toast(`Your reaction was not saved: ${error.message}`); }
    snapshot = ''; await load();
  }
  window.addEventListener('lovebooth:photo', event => { talkId = event.detail || null; $('#photoCommentInput').value = ''; renderPhotoTalk(); });
  $('#photoDialog').addEventListener('close', () => { talkId = null; });
  Object.entries(KINDS).forEach(([kind, label]) => {
    const button = make('button', 'talk-button'); button.type = 'button'; button.dataset.kind = kind; button.dataset.label = label;
    button.innerHTML = LoveStickers.svg(kind); button.append(make('span'));
    button.addEventListener('click', () => talkId && toggleReaction(talkId, kind));
    $('#photoReactions').append(button);
  });
  function renderPhotoTalk() {
    $('#photoTalk').hidden = !talkId || !state.ready;
    if (!talkId || !state.ready) return;
    $$('#photoReactions button').forEach(button => {
      const count = reactionsOf(talkId, button.dataset.kind).length;
      button.setAttribute('aria-pressed', String(isMine(talkId, button.dataset.kind)));
      button.setAttribute('aria-label', `${button.dataset.label}, ${count}`); button.title = button.dataset.label;
      $('span', button).textContent = count || '';
    });
    $('#photoComments').replaceChildren(...state.comments.filter(item => item.memory_id === talkId).map(comment => {
      const row = make('li'); row.append(make('strong', '', comment.author_name), make('p', '', comment.body));
      if (comment.user_id === myId()) {
        const remove = make('button', 'comment-remove', 'Remove'); remove.type = 'button'; remove.setAttribute('aria-label', `Remove your comment: ${comment.body.slice(0, 40)}`);
        remove.addEventListener('click', async () => {
          try { await run(client.from('lb_comments').delete().eq('id', comment.id)); await load(); } catch (error) { toast(`Could not remove it: ${error.message}`); }
        });
        row.append(remove);
      }
      return row;
    }));
  }
  $('#photoCommentForm').addEventListener('submit', async event => {
    event.preventDefault();
    const input = $('#photoCommentInput'), body = input.value.trim(), id = talkId;
    if (!body || !id || !canUse()) return;
    const name = await whoAmI(); if (!name) return;
    const button = $('#photoCommentForm button'); button.disabled = true;
    try {
      await run(client.from('lb_comments').insert({ memory_id:id, space_id:cloud.space.id, author_name:name, body }));
      if (talkId === id) input.value = '';
      await load(); $('#photoComments').lastElementChild?.scrollIntoView({ block:'nearest' });
    } catch (error) { toast(`Your comment was not sent: ${error.message}`); }
    finally { button.disabled = false; }
  });

  /* ---------- the long-distance booth ---------- */
  /* Two phones, one private realtime channel. Whoever taps first leads: it announces each pose,
     both count down and send their half, and both end up with the same four photos. */
  const HALF = [420, 630];
  const far = { channel:null, joined:false, me:'', other:null, cam:false, take:null, mine:[], theirs:[], peek:null, queue:Promise.resolve() };
  const cameraLive = () => Boolean(cameraStream?.getVideoTracks().some(track => track.readyState === 'live'));
  const isPicture = src => typeof src === 'string' && src.length < 240000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(src);
  const isRound = n => Number.isInteger(n) && n >= 0 && n < 4;
  const send = (event, payload = {}) => far.channel?.send({ type:'broadcast', event, payload:{ ...payload, from:far.me } });
  const looks = ['boothLayout', 'boothFrame', 'boothStickers', 'boothCaption'];
  const announce = () => { far.cam = cameraLive(); return far.channel.track({ name:myName(), cam:far.cam, with:far.other?.id || '' }); };

  function renderFar() {
    const inside = Boolean(far.channel), name = far.other?.name || 'your person', both = far.cam && far.other?.cam;
    $('#farJoin').hidden = inside; $('#farShoot').hidden = $('#farLeave').hidden = !inside;
    $('#farShoot').disabled = !both || Boolean(far.take);
    $('#farShoot').textContent = shotData.length ? '✦ Take 4 new ones together' : '✦ Take 4 together';
    document.body.classList.toggle('is-far', inside);
    const split = inside && cameraLive();
    $('#cameraStage').classList.toggle('is-split', split);
    $('#cameraStage').classList.toggle('me-right', Boolean(far.other && far.me > far.other.id));
    $('#farView').hidden = !split;
    if (!far.other?.cam) { $('#farPicture').hidden = true; $('#farPicture').removeAttribute('src'); }
    say('#farWaiting', far.other ? `${name}’s camera is still off` : 'Waiting for your person…');
    say('#farStatus', !inside ? 'Both of you open this page and tap the button. You will see each other, and one tap takes four photos on both phones.' :
      !far.joined ? 'Opening the booth…' : far.take ? 'Hold that pose!' : !far.other ? 'You’re in! Now ask them to open the photo booth and tap the same button.' :
      !far.cam ? `${name} is here! Turn your camera on.` : !far.other.cam ? `${name} is here. Waiting for their camera.` : `You’re both ready. Either of you can start.`);
  }
  async function joinFar() {
    if (far.channel || !canUse() || !await whoAmI() || far.channel) return;
    far.me = crypto.randomUUID(); far.other = null; far.joined = false;
    const channel = far.channel = client.channel(`lb-far:${cloud.space.id}`, { config:{ private:true, broadcast:{ self:false }, presence:{ key:far.me } } });
    renderFar();
    const hear = (event, handler) => channel.on('broadcast', { event }, ({ payload }) => { if (far.channel === channel && payload?.from === far.other?.id) handler(payload); });
    channel.on('presence', { event:'sync' }, () => { if (far.channel === channel) meet(channel.presenceState()); });
    hear('peek', ({ image }) => { if (isPicture(image)) { $('#farPicture').src = image; $('#farPicture').hidden = false; } });
    hear('shot', ({ take, round, image }) => { if (take === far.take && isRound(round) && isPicture(image)) far.theirs[round] = image; });
    hear('missing', ({ take, round }) => { if (take === far.take && far.mine[round]) send('shot', { take, round, image:far.mine[round] }); });
    hear('stop', ({ take }) => { if (take && take === far.take) far.take = null; });
    hear('pose', pose => {
      if (!isRound(pose.round) || typeof pose.take !== 'string') return;
      if (pose.round === 0 && !far.take && !shooting) begin(pose.take, pose.look);
      if (pose.take === far.take) far.queue = far.queue.then(() => follow(pose));
    });
    try { await client.realtime.setAuth(); } catch (error) { console.warn('Realtime sign-in:', error); }
    if (far.channel !== channel) return;
    channel.subscribe(status => {
      if (far.channel !== channel) return;
      if (status === 'SUBSCRIBED') { far.joined = true; announce(); renderFar(); }
      else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') { leaveFar(); toast('Could not open the shared booth. Check your connection and try again.'); }
    });
    far.peek = setInterval(() => {
      if (!far.joined) return;
      if (far.cam !== cameraLive()) { announce(); renderFar(); }
      if (far.cam && far.other && !document.hidden && video.readyState >= 2) send('peek', { image:snap(160, 240, .5) });
    }, 1000);
  }
  function meet(presence) {
    const people = Object.entries(presence).filter(([id]) => id !== far.me).map(([id, seen]) => ({ id, ...seen.at(-1) }));
    // Each phone says who it is paired with, so a third one never cuts in.
    const free = people.filter(person => !person.with || person.with === far.me);
    if (people.length && !free.length) { leaveFar(); toast('Two people are already in the booth. Try again when they are done.'); return; }
    const before = far.other?.id;
    far.other = free.find(person => person.id === before) || free[0] || null;
    if (far.other?.id !== before) announce();
    if (far.other && far.other.id !== before) { sound('point'); toast(`${far.other.name || 'Someone'} is in the booth with you! ♡`); }
    if (before && far.other?.id !== before) far.take = null;
    renderFar();
  }
  function leaveFar() {
    if (!far.channel) return;
    if (far.take) send('stop', { take:far.take });
    clearInterval(far.peek); client.removeChannel(far.channel);
    Object.assign(far, { channel:null, joined:false, other:null, take:null, cam:false });
    renderFar();
  }
  const snap = (w, h, quality) => photoFrom(video, facingMode === 'user', w, h, quality);
  function begin(take, look) {
    Object.assign(far, { take, mine:[], theirs:[] }); shooting = true;
    // Both strips use the look of whoever started.
    looks.forEach(id => {
      const field = $(`#${id}`), value = look?.[id]; if (typeof value !== 'string') return;
      if (field.tagName !== 'SELECT') field.value = value.slice(0, 42);
      else if ([...field.options].some(option => option.value === value)) field.value = value;
    });
    shotData = []; motionClips = []; renderShots(); renderFar();
  }
  async function pose(round, seconds) {
    const take = far.take;
    await runCountdown(seconds);
    if (!take || far.take !== take || !cameraLive()) throw new Error('stopped');
    far.mine[round] = snap(...HALF, .82); sound('shutter'); flashScreen();
    send('shot', { take, round, image:far.mine[round] });
    for (let waited = 0; !far.theirs[round]; waited += 100) {
      if (far.take !== take || waited >= 12000) throw new Error('stopped');
      if (waited && waited % 3000 === 0) send('missing', { take, round });
      await wait(100);
    }
    const canvas = document.createElement('canvas'), [w, h] = HALF; canvas.width = w * 2; canvas.height = h;
    const ctx = canvas.getContext('2d'), meRight = far.me > far.other.id;
    ctx.drawImage(await imageFromDataUrl(far.mine[round]), meRight ? w : 0, 0, w, h);
    ctx.drawImage(await imageFromDataUrl(far.theirs[round]), meRight ? 0 : w, 0, w, h);
    ctx.fillStyle = '#fff'; ctx.fillRect(w - 3, 0, 6, h);
    shotData.push(canvas.toDataURL('image/jpeg', .9)); motionClips.push(null); renderShots();
    $$('.shot-slot')[round].classList.add('is-new');
  }
  function finish(error) {
    shooting = false; $('#cameraCountdown').hidden = true;
    if (error) {
      if (far.take) send('stop', { take:far.take });
      if (error.message !== 'stopped') console.error(error);
      shotData = []; motionClips = []; renderShots(); toast('The shared photos stopped halfway. Check that you’re both still here, then try again.');
    } else renderStrip({ reveal:true });
    // Keep answering "missing" for a moment in case their last photo got lost.
    const take = far.take; setTimeout(() => { if (far.take === take) { far.take = null; renderFar(); } }, error ? 0 : 3500);
    refreshCameraControls(); renderFar();
  }
  async function follow({ take, round, seconds }) {
    if (far.take !== take || shotData.length !== round) return;
    try { await pose(round, Math.min(10, Math.max(1, Number(seconds) || 3))); if (round === 3) finish(); }
    catch (error) { finish(error); }
  }
  $('#farJoin').addEventListener('click', async () => { await joinFar(); if (far.channel && !cameraLive()) startCamera(); });
  $('#farLeave').addEventListener('click', leaveFar);
  $('#farShoot').addEventListener('click', async () => {
    if (far.take || shooting || !far.other?.cam || !cameraLive()) return;
    const take = crypto.randomUUID(), look = Object.fromEntries(looks.map(id => [id, $(`#${id}`).value]));
    // Two phones cannot start together without a countdown.
    const seconds = Number($('#boothCountdown').value) || 3;
    begin(take, look);
    try {
      for (let round = 0; round < 4; round++) {
        send('pose', { take, round, seconds, look:round ? undefined : look });
        await pose(round, seconds); await wait(500);
      }
      finish();
    } catch (error) { finish(error); }
  });
  window.addEventListener('hashchange', () => { if (location.hash !== '#studio') leaveFar(); });
  window.addEventListener('pagehide', leaveFar);

  /* ---------- on your phone: install and reminders ---------- */
  const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const canPush = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  let installPrompt = null;
  if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('sw.js').catch(error => console.warn('Offline support is off:', error));
  function renderInstall() {
    const done = installed();
    $('#installApp').hidden = done || !installPrompt;
    say('#installHint', done ? 'LoveBooth is on this device already. ♡' : installPrompt ? 'Opens full screen from your home screen, like any other app.' :
      isIos ? 'In Safari, tap the Share button, then “Add to Home Screen”.' : 'Open your browser’s menu, then choose “Install app” or “Add to Home screen”.');
  }
  window.addEventListener('beforeinstallprompt', event => { event.preventDefault(); installPrompt = event; renderInstall(); });
  window.addEventListener('appinstalled', () => { installPrompt = null; renderInstall(); });
  $('#installApp').addEventListener('click', async () => {
    const prompt = installPrompt; if (!prompt) return;
    installPrompt = null; await prompt.prompt(); renderInstall();
  });
  const clock = hour => `${hour % 12 || 12}:00 ${hour < 12 ? 'AM' : 'PM'}`;
  for (let hour = 0; hour < 24; hour++) $('#reminderHour').append(new Option(clock(hour), hour, hour === 20, hour === 20));
  let reminding = false;
  const subscription = async () => canPush ? (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() : null;
  function renderReminder(message) {
    $('#reminderToggle').textContent = reminding ? 'Turn reminder off' : 'Remind me daily';
    $('#reminderToggle').disabled = !canPush; $('#reminderHour').disabled = reminding || !canPush;
    say('#reminderStatus', message || (!canPush ? (isIos && !installed() ? 'On iPhone, add LoveBooth to your home screen first. Then open it from there.' : 'This browser cannot show reminders.') :
      reminding ? `On. We’ll nudge you around ${clock(Number($('#reminderHour').value))} if there’s no photo strip yet that day.` : 'Only on days with no photo strip yet.'));
  }
  async function refreshReminder() {
    try {
      const current = await subscription(), space = cloud?.space?.id;
      let row = null;
      if (current && !cloud?.user && client) await current.unsubscribe();
      else if (current && space) row = (await client.from('lb_push_subs').select('space_id,hour').eq('endpoint', current.endpoint).maybeSingle()).data;
      reminding = Boolean(row && row.space_id === space);
      if (reminding) $('#reminderHour').value = row.hour;
    } catch (error) { console.warn('Reminder check:', error); }
    renderReminder();
  }
  $('#reminderToggle').addEventListener('click', async () => {
    const button = $('#reminderToggle');
    // Ask first: phones only allow this question right after a tap.
    const permission = reminding || !cloud?.space || !state.ready ? 'granted' : await Notification.requestPermission();
    if (!reminding && !canUse()) return;
    if (permission !== 'granted') { renderReminder('Notifications are blocked. Allow them for this site in your browser settings, then try again.'); return; }
    button.disabled = true;
    let message = '';
    try {
      const old = await subscription();
      if (old) { await client.from('lb_push_subs').delete().eq('endpoint', old.endpoint); await old.unsubscribe(); }
      if (reminding) reminding = false;
      else {
        const { data, error } = await client.functions.invoke('remind', { body:{} });
        if (error || !data?.key) throw new Error('the reminder service is not set up yet (see “Reminders” in the README).');
        const registration = await navigator.serviceWorker.ready;
        const key = Uint8Array.from(atob(data.key.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
        const fresh = await registration.pushManager.subscribe({ userVisibleOnly:true, applicationServerKey:key });
        await run(client.from('lb_push_subs').insert({ endpoint:fresh.endpoint, space_id:cloud.space.id, hour:Number($('#reminderHour').value), tz:Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Manila' }));
        reminding = true;
      }
    } catch (error) { message = `Reminder not changed: ${error.message}`; }
    renderReminder(message);
  });

  /* ---------- monthly recap ---------- */
  const recordDay = record => record.memory_date || record.photo_day;
  const monthName = month => new Date(`${month}-15T12:00:00`).toLocaleDateString('en-US', { month:'long', year:'numeric' });
  function longestStreak(days) {
    const set = new Set(days); let best = 0;
    for (const day of set) {
      if (set.has(dayBefore(day))) continue;
      let length = 1, next = day;
      while (set.has(next = new Date(Date.parse(`${next}T12:00:00Z`) + DAY).toISOString().slice(0, 10))) length++;
      best = Math.max(best, length);
    }
    return best;
  }
  let recapSerial = 0;
  async function buildRecap() {
    const serial = ++recapSerial, month = $('#recapMonth').value, sheet = $('#recapSheet'), space = cloud.space;
    $('#recapPrint').disabled = true;
    let answers = [];
    if (state.ready) try {
      const [year, number] = month.split('-').map(Number), after = new Date(Date.UTC(year, number, 1)).toISOString().slice(0, 10);
      answers = await run(client.from('lb_answers').select('day,user_id,author_name,question,body').eq('space_id', space.id).gte('day', `${month}-01`).lt('day', after).order('day').limit(200));
    } catch (error) { console.warn('Recap answers:', error); }
    if (serial !== recapSerial || cloud.space?.id !== space.id) return;
    const records = cloud.records.filter(record => record.imageUrl && recordDay(record)?.startsWith(month)).sort((a, b) => recordDay(a).localeCompare(recordDay(b)));
    const strips = records.filter(record => record.kind === 'booth'), streak = longestStreak(strips.map(record => record.photo_day));
    const love = record => reactionsOf(record.id).length + state.comments.filter(item => item.memory_id === record.id).length;
    const favourite = records.reduce((best, record) => love(record) > (best ? love(best) : 0) ? record : best, null);
    const head = make('header', 'recap-head'), facts = [];
    if (strips.length) facts.push(plainCount(strips.length, 'photo strip'));
    if (records.length > strips.length) facts.push(records.length - strips.length === 1 ? '1 memory' : `${records.length - strips.length} memories`);
    if (streak > 1) facts.push(`${streak} booth days in a row`);
    head.append(make('p', 'recap-name', space.name), make('h3', '', monthName(month)), make('p', 'recap-facts', facts.join(', ') || 'A quiet month, still ours.'));
    const shown = records.slice(0, 24), photos = make('div', 'recap-photos');
    photos.append(...shown.map(record => {
      const figure = make('figure', `${record.kind === 'booth' ? 'is-strip' : ''}${record === favourite ? ' is-favourite' : ''}`), img = make('img');
      img.src = record.imageUrl; img.alt = '';
      figure.append(img, make('figcaption', '', record === favourite ? `Most loved: ${displayTitle(record)}` : displayTitle(record)));
      return figure;
    }));
    const parts = [head, photos];
    if (records.length > shown.length) parts.push(make('p', 'recap-more', `and ${records.length - shown.length} more in our scrapbook`));
    const talks = groupAnswers(answers).filter(([, list]) => list.length > 1).slice(0, 6);
    if (talks.length) {
      const box = make('div', 'recap-talks'); box.append(make('h4', '', 'Things we told each other'));
      talks.forEach(([, list]) => {
        const talk = make('div', 'recap-talk'); talk.append(make('strong', '', list[0].question));
        list.forEach(answer => talk.append(make('p', '', `${answer.author_name}: ${answer.body}`)));
        box.append(talk);
      });
      parts.push(box);
    }
    sheet.replaceChildren(...parts);
    say('#recapStatus', ''); $('#recapPrint').disabled = false;
  }
  $('#recapOpen').addEventListener('click', () => {
    if (!cloud?.space) { toast(NEEDS_SPACE); return; }
    const months = [...new Set(cloud.records.map(recordDay).filter(Boolean).map(day => day.slice(0, 7)))].sort().reverse();
    if (!months.length) { toast('Save a photo first. Then your month can be printed.'); return; }
    $('#recapMonth').replaceChildren(...months.map(month => new Option(monthName(month), month)));
    $('#recapDialog').showModal(); buildRecap();
  });
  $('#recapMonth').addEventListener('change', buildRecap);
  $('#recapPrint').addEventListener('click', async () => {
    say('#recapStatus', 'Getting the photos ready…');
    $('#printRoot')?.remove();
    const root = make('div', 'recap-sheet'); root.id = 'printRoot'; root.append(...$('#recapSheet').cloneNode(true).childNodes); document.body.append(root);
    await Promise.all($$('img', root).map(img => img.decode().catch(() => img.closest('figure').remove())));
    await document.fonts?.ready;
    document.body.classList.add('is-recap'); say('#recapStatus', 'To keep a copy, choose “Save as PDF” as the printer.');
    window.print();
  });
  window.addEventListener('afterprint', () => { document.body.classList.remove('is-recap'); $('#printRoot')?.remove(); });

  render(); renderInstall(); renderReminder();
  if (cloud?.space) { load(); refreshReminder(); }
})();
