/* Wurm Financial Terminal v3 — 100% Offline Canvas & Blotter Engine */
(function () {
  "use strict";

  const DATA = window.__WURM_DATA__ || { players: {}, records: [], upkeeps: [], categories: {} };
  const errBanner = document.getElementById("errorBanner");

  const CATEGORIES = DATA.categories || {
    DEPOSITO: "Depósito Bancário",
    SAQUE_BANCO: "Saque Bancário",
    ENTREGA_COD: "Recebimento COD (Wagoner)",
    CORREIO_TAXA: "Correio / Taxa / COD Pago",
    COMPRA_LOJA: "Compra em Loja/Mercador",
    MOEDAS: "Moedas Recebidas",
    CONSULTA_SALDO: "Consulta /balances",
    AJUSTE_NAO_EXPLICADO: "Não Explicado (Remoto/Offline)",
  };

  // Multi-player registry: { [playerName]: { player, records, upkeeps } }
  const PLAYERS_MAP = {};
  if (DATA.players && Object.keys(DATA.players).length > 0) {
    for (const [k, ds] of Object.entries(DATA.players)) {
      PLAYERS_MAP[k] = ds;
    }
  } else if (Array.isArray(DATA.records) && DATA.records.length > 0) {
    const pName = DATA.player || "Player";
    PLAYERS_MAP[pName] = {
      player: pName,
      records: DATA.records,
      upkeeps: DATA.upkeeps || [],
      aux_wallets: DATA.aux_wallets || null,
    };
  }

  let activePlayer = DATA.player || Object.keys(PLAYERS_MAP)[0] || "";
  let ALL_RECORDS = (PLAYERS_MAP[activePlayer] && PLAYERS_MAP[activePlayer].records) || [];
  let ALL_UPKEEPS = (PLAYERS_MAP[activePlayer] && PLAYERS_MAP[activePlayer].upkeeps) || [];
  let ALL_AUX = (PLAYERS_MAP[activePlayer] && PLAYERS_MAP[activePlayer].aux_wallets) || null;

  function loadAuxChartState() {
    try {
      const raw = localStorage.getItem("wurm_fin_aux_chart");
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          marks: Boolean(parsed.marks),
          rift: Boolean(parsed.rift),
          jackal: Boolean(parsed.jackal),
        };
      }
    } catch (_) {}
    return { marks: false, rift: false, jackal: false };
  }

  function saveAuxChartState() {
    try {
      localStorage.setItem("wurm_fin_aux_chart", JSON.stringify(state.auxChart));
    } catch (_) {}
  }

  // State
  const state = {
    player: activePlayer,
    year: "all",
    from: "2026-01-02",
    to: "2026-11-24",
    unit: "g", // 'g', 's', 'i'
    flowMode: "auto", // 'auto', 'daily', 'monthly'
    breakdownTab: "cat", // 'cat', 'cod', 'upkeep', 'notes', 'aux'
    rightTab: "heatmap", // 'heatmap', 'compare'
    sortKey: "iso",
    sortAsc: false,
    theme: localStorage.getItem("wurm_fin_theme") || "dark",
    customNotes: loadCustomNotes(),
    compareMonthA: "2026-09",
    compareMonthB: "2026-10",
    showChartMilestones: localStorage.getItem("wurm_fin_pins") !== "0",
    milestonesExpanded: localStorage.getItem("wurm_fin_ms_open") !== "0",
    auxChart: loadAuxChartState(),
    highlightIso: null,
    auxHighlightDate: null,
  };

  let currentMilestones = null;

  function loadCustomNotes() {
    try {
      const saved = localStorage.getItem("wurm_fin_notes");
      if (saved) return JSON.parse(saved);
    } catch (_) {}
    return (DATA.annotations || []).slice();
  }

  function saveCustomNotes() {
    try {
      localStorage.setItem("wurm_fin_notes", JSON.stringify(state.customNotes));
    } catch (_) {}
  }

  // Formatting utilities
  function fmtWurmPlain(iron, signed = false) {
    let sign = "";
    if (signed) {
      if (iron > 0) sign = "+";
      else if (iron < 0) sign = "-";
    } else if (iron < 0) {
      sign = "-";
    }
    let rem = Math.abs(Math.round(iron));
    const g = Math.floor(rem / 1000000);
    rem %= 1000000;
    const s = Math.floor(rem / 10000);
    rem %= 10000;
    const c = Math.floor(rem / 100);
    const i = rem % 100;
    const parts = [];
    if (g) parts.push(g + "g");
    if (s || g) parts.push(s + "s");
    if (c || s || g) parts.push(c + "c");
    parts.push(i + "i");
    return sign + parts.join(" ");
  }

  function fmtWurmHTML(iron, signed = false) {
    let sign = "";
    if (signed) {
      if (iron > 0) sign = "+";
      else if (iron < 0) sign = "-";
    } else if (iron < 0) {
      sign = "-";
    }
    let rem = Math.abs(Math.round(iron));
    const g = Math.floor(rem / 1000000);
    rem %= 1000000;
    const s = Math.floor(rem / 10000);
    rem %= 10000;
    const c = Math.floor(rem / 100);
    const i = rem % 100;
    const parts = [];
    if (g) parts.push(`<span class="u-g">${g}g</span>`);
    if (s || g) parts.push(`<span class="u-s">${s}s</span>`);
    if (c || s || g) parts.push(`<span class="u-c">${c}c</span>`);
    parts.push(`<span class="u-i">${i}i</span>`);
    return sign + parts.join(" ");
  }

  function ironToUnit(iron) {
    if (state.unit === "g") return iron / 1000000;
    if (state.unit === "s") return iron / 10000;
    return iron;
  }

  function fmtAxisUnit(val) {
    if (state.unit === "g") return val.toFixed(2) + "g";
    if (state.unit === "s") return val.toFixed(0) + "s";
    return Math.round(val).toLocaleString("pt-BR") + "i";
  }

  function esc(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmtDateBR(ymd) {
    if (!ymd || ymd.length < 10) return ymd || "";
    return `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}/${ymd.slice(0, 4)}`;
  }

  function fmtDateTimeBR(ts) {
    if (!ts) return "—";
    return String(ts).replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, "$3/$2/$1");
  }

  function fmtYearMonthBR(ym) {
    if (!ym || ym.length < 7) return ym || "—";
    if (ym.length >= 10) return fmtDateBR(ym);
    return `${ym.slice(5, 7)}/${ym.slice(0, 4)}`;
  }

  function daysInclusive(d1, d2) {
    const t1 = new Date(d1 + "T00:00:00").getTime();
    const t2 = new Date(d2 + "T00:00:00").getTime();
    return Math.max(1, Math.round((t2 - t1) / 86400000) + 1);
  }

  function shiftDate(ymd, deltaDays) {
    const d = new Date(ymd + "T12:00:00");
    d.setDate(d.getDate() + deltaDays);
    return d.toISOString().slice(0, 10);
  }

  function lastDayOfMonth(year, month) {
    const d = new Date(year, month, 0);
    return `${year}-${String(month).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function yearBounds(yr) {
    if (!ALL_RECORDS.length) return { min: "2026-01-01", max: "2026-11-24" };
    const sub = yr === "all" ? ALL_RECORDS : ALL_RECORDS.filter((r) => r.year === Number(yr));
    if (!sub.length) return { min: ALL_RECORDS[0].date, max: ALL_RECORDS[ALL_RECORDS.length - 1].date };
    return { min: sub[0].date, max: sub[sub.length - 1].date };
  }

  function populatePlayerSelect() {
    const sel = document.getElementById("playerSelect");
    const names = Object.keys(PLAYERS_MAP).sort((a, b) => {
      const ra = (PLAYERS_MAP[a].records || []).length;
      const rb = (PLAYERS_MAP[b].records || []).length;
      return rb - ra;
    });
    sel.innerHTML = names
      .map((name) => {
        const recs = PLAYERS_MAP[name].records || [];
        const lastBal = recs.length ? fmtWurmPlain(recs[recs.length - 1].iron) : "0i";
        return `<option value="${esc(name)}" ${name === activePlayer ? "selected" : ""}>${esc(name.toUpperCase())} (${recs.length} ops · ${lastBal})</option>`;
      })
      .join("");
  }

  function switchPlayer(newPlayer, resetDates = true) {
    if (!PLAYERS_MAP[newPlayer]) return;
    activePlayer = newPlayer;
    state.player = newPlayer;
    state.highlightIso = null;
    ALL_RECORDS = PLAYERS_MAP[newPlayer].records || [];
    ALL_UPKEEPS = PLAYERS_MAP[newPlayer].upkeeps || [];
    ALL_AUX = PLAYERS_MAP[newPlayer].aux_wallets || null;
    currentMilestones = computeCareerMilestones(ALL_RECORDS);
    populatePlayerSelect();
    rebuildYearStrip();
    if (resetDates && ALL_RECORDS.length) {
      const b26 = ALL_RECORDS.some((r) => r.year === 2026) ? yearBounds(2026) : yearBounds("all");
      state.year = ALL_RECORDS.some((r) => r.year === 2026) ? 2026 : "all";
      state.from = b26.min;
      state.to = b26.max;
      syncYearStripUI();
    }
    refreshAll();
  }

  // Client-side Wurm _Event.*.txt parser (zero-Python browser mode!)
  function parseWurmMoneyJS(text, shortMode) {
    const re = shortMode ? /(\d+)\s*([gsci])\b/gi : /(\d+)\s*(gold|silver|copper|iron)\b/gi;
    const weights = { g: 1000000, gold: 1000000, s: 10000, silver: 10000, c: 100, copper: 100, i: 1, iron: 1 };
    let match;
    let total = 0;
    let found = false;
    while ((match = re.exec(text)) !== null) {
      found = true;
      total += parseInt(match[1], 10) * weights[match[2].toLowerCase()];
    }
    return found ? total : null;
  }

  function fmtGapJS(secs) {
    const s = Math.max(0, Math.floor(secs));
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    if (d > 0) return `${d}d ${h}h`;
    if (h > 0) return `${h}h ${m}m`;
    if (m > 0) return `${m}m`;
    return `${s}s`;
  }

  function fmtPtsCompact(n) {
    const abs = Math.abs(n);
    if (abs >= 1000) return (n / 1000).toFixed(abs >= 10000 ? 0 : 1) + "k";
    return String(Math.round(n));
  }

  function fmtPtsSigned(n) {
    if (n > 0) return "+" + n.toLocaleString("pt-BR");
    if (n < 0) return n.toLocaleString("pt-BR");
    return "0";
  }

  function buildAuxWalletsJS(auxSnaps, auxEvents, records) {
    if ((!auxSnaps || !auxSnaps.length) && (!auxEvents || !auxEvents.length)) {
      return {
        has_data: false,
        has_jackal: false,
        latest: { marks: 0, rift: 0, jackal: 0, ts: "" },
        peaks: { marks: 0, rift: 0, jackal: 0 },
        snapshots: [],
        monthly: [],
        events: [],
      };
    }

    const shopDates = new Set();
    for (const r of records || []) {
      if (r.category === "COMPRA_LOJA") shopDates.add(r.date);
    }

    const snapsOut = [];
    const inferredEvs = [];
    let peakM = 0;
    let peakR = 0;
    let peakJ = 0;

    auxSnaps.forEach((s, idx) => {
      const prev = idx > 0 ? auxSnaps[idx - 1] : null;
      const dM = prev ? s.marks - prev.marks : 0;
      const dR = prev ? s.rift - prev.rift : 0;
      const dJ = prev ? s.jackal - prev.jackal : 0;
      if (s.marks > peakM) peakM = s.marks;
      if (s.rift > peakR) peakR = s.rift;
      if (s.jackal > peakJ) peakJ = s.jackal;

      const ts = s.iso.replace("T", " ");
      const date = s.iso.slice(0, 10);
      const ym = s.iso.slice(0, 7);
      snapsOut.push({
        iso: s.iso,
        ts,
        date,
        ym,
        marks: s.marks,
        rift: s.rift,
        jackal: s.jackal,
        d_marks: dM,
        d_rift: dR,
        d_jackal: dJ,
      });

      if (idx > 0 && dM !== 0) {
        const hint = dM < 0 && shopDates.has(date) ? " (compra na Loja Oficial)" : "";
        const detail =
          dM > 0
            ? `Crédito de Marks detectado via /balances (${prev.marks} → ${s.marks})`
            : `Uso de Marks na loja${hint} (${prev.marks} → ${s.marks})`;
        inferredEvs.push({ iso: s.iso, ts, date, currency: "marks", delta: dM, detail });
      }
    });

    const explicitOut = (auxEvents || []).map((e) => ({
      iso: e.iso,
      ts: e.iso.replace("T", " "),
      date: e.iso.slice(0, 10),
      currency: e.currency,
      delta: e.delta,
      detail: e.detail,
    }));
    const allEvents = explicitOut.concat(inferredEvs).sort((a, b) => a.iso.localeCompare(b.iso));

    const monthsMap = new Map();
    for (const sn of snapsOut) {
      if (!monthsMap.has(sn.ym)) monthsMap.set(sn.ym, []);
      monthsMap.get(sn.ym).push(sn);
    }

    const monthlyOut = [];
    let prevMC = snapsOut.length ? snapsOut[0].marks : 0;
    let prevRC = snapsOut.length ? snapsOut[0].rift : 0;
    let prevJC = snapsOut.length ? snapsOut[0].jackal : 0;

    Array.from(monthsMap.keys())
      .sort()
      .forEach((ym, mIdx) => {
        const ms = monthsMap.get(ym);
        const firstS = ms[0];
        const lastS = ms[ms.length - 1];
        const openM = mIdx > 0 ? prevMC : firstS.marks;
        const openR = mIdx > 0 ? prevRC : firstS.rift;
        const openJ = mIdx > 0 ? prevJC : firstS.jackal;

        monthlyOut.push({
          ym,
          count: ms.length,
          marks_close: lastS.marks,
          marks_delta: lastS.marks - openM,
          marks_peak: Math.max(...ms.map((x) => x.marks)),
          rift_close: lastS.rift,
          rift_delta: lastS.rift - openR,
          rift_peak: Math.max(...ms.map((x) => x.rift)),
          jackal_close: lastS.jackal,
          jackal_delta: lastS.jackal - openJ,
          jackal_peak: Math.max(...ms.map((x) => x.jackal)),
        });
        prevMC = lastS.marks;
        prevRC = lastS.rift;
        prevJC = lastS.jackal;
      });

    const latestSnap = snapsOut.length ? snapsOut[snapsOut.length - 1] : { marks: 0, rift: 0, jackal: 0, ts: "" };
    const hasJackal = peakJ > 0 || explicitOut.some((e) => e.currency === "jackal");

    return {
      has_data: Boolean(snapsOut.length || allEvents.length),
      has_jackal: hasJackal,
      latest: { marks: latestSnap.marks, rift: latestSnap.rift, jackal: latestSnap.jackal, ts: latestSnap.ts },
      peaks: { marks: peakM, rift: peakR, jackal: peakJ },
      snapshots: snapsOut,
      monthly: monthlyOut,
      events: allEvents,
    };
  }

  async function handleBrowserFiles(fileList) {
    const eventFiles = Array.from(fileList).filter((f) => /^_Event\.\d{4}-\d{2}\.txt$/i.test(f.name));
    if (!eventFiles.length) {
      alert("Nenhum arquivo '_Event.YYYY-MM.txt' encontrado na pasta selecionada. Escolha a pasta 'players', a pasta do personagem ou a pasta 'logs'.");
      return;
    }

    // Group files by character name inferred from webkitRelativePath (e.g. players/CharName/logs/_Event...)
    const byChar = new Map();
    for (const f of eventFiles) {
      const rel = (f.webkitRelativePath || f.name).replace(/\\/g, "/");
      const parts = rel.split("/");
      let charName = "Player";
      const logsIdx = parts.findIndex((p) => p.toLowerCase() === "logs");
      if (logsIdx > 0) charName = parts[logsIdx - 1];
      else if (parts.length >= 2) charName = parts[0];
      if (!byChar.has(charName)) byChar.set(charName, []);
      byChar.get(charName).push(f);
    }

    for (const [charName, files] of byChar.entries()) {
      files.sort((a, b) => a.name.localeCompare(b.name));
      const rawEvents = [];
      const upkeeps = [];
      const rawAuxSnaps = [];
      const rawAuxEvents = [];

      for (const file of files) {
        const text = await file.text();
        const lines = text.split(/\r?\n/);
        let curDate = null;
        let lastTimeSec = null;
        const recent = [];
        let pendingAux = null;

        const flushPendingAux = () => {
          if (pendingAux) {
            rawAuxSnaps.push(pendingAux);
            pendingAux = null;
          }
        };

        for (const raw of lines) {
          const line = raw.trim();
          if (!line) continue;
          const mStart = /^Logging started (\d{4}-\d{2}-\d{2})/.exec(line);
          if (mStart) {
            flushPendingAux();
            curDate = mStart[1];
            lastTimeSec = null;
            recent.length = 0;
            continue;
          }
          const mTime = /^\[(\d{2}:\d{2}:\d{2})\]\s*(.*)$/.exec(line);
          if (!mTime || !curDate) continue;
          const tStr = mTime[1];
          const body = mTime[2];
          const [hh, mm, ss] = tStr.split(":").map(Number);
          const tSec = hh * 3600 + mm * 60 + ss;
          if (lastTimeSec !== null && ((lastTimeSec >= 72000 && tSec <= 14400) || lastTimeSec - tSec > 3600)) {
            curDate = shiftDate(curDate, 1);
          }
          lastTimeSec = tSec;
          const iso = `${curDate}T${tStr}`;
          const tsMs = new Date(iso).getTime();

          if (pendingAux) {
            const dtAux = (tsMs - pendingAux.tsMs) / 1000;
            if (dtAux >= 0 && dtAux <= 1) {
              let ma;
              if ((ma = /^Marks:\s*([\d,]+)$/i.exec(body))) {
                pendingAux.marks = parseInt(ma[1].replace(/,/g, ""), 10);
                continue;
              }
              if ((ma = /^Rift Points:\s*([\d,]+)$/i.exec(body))) {
                pendingAux.rift = parseInt(ma[1].replace(/,/g, ""), 10);
                continue;
              }
              if ((ma = /^Jackal Points:\s*([\d,]+)$/i.exec(body))) {
                pendingAux.jackal = parseInt(ma[1].replace(/,/g, ""), 10);
                continue;
              }
            } else {
              flushPendingAux();
            }
          }

          let me;
          if ((me = /^You spend\s+(\d+)\s+points and recharge the\s+(.+?)\.$/i.exec(body))) {
            const pts = parseInt(me[1], 10);
            rawAuxEvents.push({ iso, currency: "rift", delta: -pts, detail: `Recarga (${me[2]}): -${pts} Rift pts` });
          } else if ((me = /^(?:For helping to destroy .+?,\s*y|Y)ou have earned\s+(\d+)\s+Jackal [Pp]oints.*$/.exec(body))) {
            rawAuxEvents.push({ iso, currency: "jackal", delta: parseInt(me[1], 10), detail: body });
          } else if (/^You feel your knowledge grow after your time spent on Jackal and gain some Jackal Points.*$/i.test(body)) {
            rawAuxEvents.push({ iso, currency: "jackal", delta: null, detail: "Bônus de aprendizado de skills em Jackal" });
          }

          const mUp = /^You pay\s+(.+?)\s+(in village upkeep chips\s+)?to the upkeep fund of\s+(.+?)\.$/i.exec(body);
          if (mUp) {
            const uIron = parseWurmMoneyJS(mUp[1], false);
            if (uIron) {
              upkeeps.push({
                ts: `${curDate} ${tStr}`,
                date: curDate,
                year: Number(curDate.slice(0, 4)),
                month: Number(curDate.slice(5, 7)),
                iron: uIron,
                fmt: fmtWurmPlain(uIron),
                deed: mUp[3].trim(),
                is_chips: Boolean(mUp[2]),
                raw: body,
              });
            }
          }

          let ironVal = null;
          let lineType = "";
          let m;
          if ((m = /^Bank balance:\s*(.+)$/.exec(body))) {
            flushPendingAux();
            ironVal = parseWurmMoneyJS(m[1], true);
            lineType = "balances";
            if (ironVal !== null) {
              pendingAux = { tsMs, iso, marks: 0, rift: 0, jackal: 0 };
            }
          } else if ((m = /^Your available money in the bank is now\s+(.+?)\.$/.exec(body))) {
            ironVal = parseWurmMoneyJS(m[1], false);
            lineType = "available";
          } else if ((m = /^You now have\s+(.+?)\s+in the bank\.$/.exec(body))) {
            ironVal = parseWurmMoneyJS(m[1], false);
            lineType = "now_have";
          }

          if (ironVal !== null) {
            let trig = "";
            let counterparty = "";
            if (lineType !== "balances") {
              for (let i = recent.length - 1; i >= 0; i--) {
                const dt = (tsMs - recent[i].tsMs) / 1000;
                if (dt > 5 || dt < 0) continue;
                const txt = recent[i].body;
                let mt;
                if (/^Deposited\s+.+\.$/i.test(txt) || /^(?:The items are now available and y|Y)ou have been charged\s+.+\.$/i.test(txt) || /^Thank you for your order!/i.test(txt) || /^You receive\s+.+\s+coins?\.$/i.test(txt)) {
                  trig = txt;
                  break;
                }
                if ((mt = /^Your delivery to\s+([A-Za-z0-9_]+)\s+has been paid\.$/i.exec(txt))) {
                  trig = txt;
                  counterparty = mt[1];
                  break;
                }
              }
            }
            rawEvents.push({ iso, tsMs, iron: ironVal, lineType, trig, counterparty });
          } else {
            recent.push({ tsMs, body });
            if (recent.length > 15) recent.shift();
          }
        }
        flushPendingAux();
      }

      if (!rawEvents.length) continue;
      rawEvents.sort((a, b) => a.iso.localeCompare(b.iso));

      // Deduplicate & coalesce <= 5s
      const coalesced = [];
      for (const ev of rawEvents) {
        if (coalesced.length) {
          const prev = coalesced[coalesced.length - 1];
          const dt = (ev.tsMs - prev.tsMs) / 1000;
          if (ev.iron === prev.iron && dt <= 5) {
            if (!prev.trig && ev.trig) coalesced[coalesced.length - 1] = ev;
            continue;
          }
        }
        coalesced.push(ev);
      }

      const records = coalesced.map((ev, idx) => {
        const prev = idx > 0 ? coalesced[idx - 1] : null;
        const delta = prev ? ev.iron - prev.iron : 0;
        const gapSec = prev ? Math.max(0, Math.round((ev.tsMs - prev.tsMs) / 1000)) : 0;
        const gap = idx > 0 ? fmtGapJS(gapSec) : "";
        let category = "AJUSTE_NAO_EXPLICADO";
        let explained = false;
        let context = "Movimentação sem gatilho local (Trader / COD remoto / Upkeep)";

        if (idx === 0 || delta === 0) {
          category = "CONSULTA_SALDO";
          explained = true;
          context = idx === 0 ? "Saldo inicial registrado no log" : (ev.trig || "Consulta de saldo (sem variação)");
        } else if (ev.trig) {
          if (/^Deposited/i.test(ev.trig)) {
            category = "DEPOSITO"; explained = true; context = ev.trig;
          } else if (ev.counterparty) {
            category = "ENTREGA_COD"; explained = delta > 0; context = `Pagamento de entrega (Wagoner COD) por ${ev.counterparty}`;
          } else if (/charged/i.test(ev.trig)) {
            category = "CORREIO_TAXA"; explained = true; context = ev.trig;
          } else if (/Thank you for your order/i.test(ev.trig)) {
            category = "COMPRA_LOJA"; explained = true; context = ev.trig;
          } else {
            category = "MOEDAS"; explained = true; context = ev.trig;
          }
        } else if (ev.lineType === "now_have" && delta < 0) {
          category = "SAQUE_BANCO"; explained = true; context = "Saque em moedas / operação direta no banco";
        } else if (ev.lineType === "balances") {
          context = gapSec >= 3600 ? `Janela cega de ${gap} verificada via /balances` : "Diferença detectada via /balances";
        }

        const dateStr = ev.iso.slice(0, 10);
        return {
          id: idx,
          ts: ev.iso.replace("T", " "),
          date: dateStr,
          year: Number(dateStr.slice(0, 4)),
          month: Number(dateStr.slice(5, 7)),
          iso: ev.iso,
          iron: ev.iron,
          fmt: fmtWurmPlain(ev.iron),
          delta_iron: delta,
          delta_fmt: idx > 0 ? fmtWurmPlain(delta, true) : "Inicial",
          gap_sec: gapSec,
          gap,
          line_type: ev.lineType,
          category,
          category_label: CATEGORIES[category] || category,
          explained,
          counterparty: ev.counterparty,
          context,
        };
      });

      const dedupAuxMap = new Map();
      for (const s of rawAuxSnaps) {
        const ex = dedupAuxMap.get(s.iso);
        if (!ex || s.marks + s.rift + s.jackal > ex.marks + ex.rift + ex.jackal) {
          dedupAuxMap.set(s.iso, s);
        }
      }
      const sortedAuxSnaps = Array.from(dedupAuxMap.values()).sort((a, b) => a.iso.localeCompare(b.iso));

      const dedupAuxEvs = new Map();
      for (const e of rawAuxEvents) {
        dedupAuxEvs.set(`${e.iso}|${e.currency}|${e.detail}`, e);
      }
      const sortedAuxEvs = Array.from(dedupAuxEvs.values()).sort((a, b) => a.iso.localeCompare(b.iso));

      const auxWallets = buildAuxWalletsJS(sortedAuxSnaps, sortedAuxEvs, records);
      PLAYERS_MAP[charName] = { player: charName, records, upkeeps, aux_wallets: auxWallets };
    }

    // Select character from loaded batch with most records
    let bestChar = activePlayer;
    let bestCount = -1;
    for (const cname of byChar.keys()) {
      const cnt = (PLAYERS_MAP[cname] && PLAYERS_MAP[cname].records.length) || 0;
      if (cnt > bestCount) {
        bestCount = cnt;
        bestChar = cname;
      }
    }
    if (bestChar && PLAYERS_MAP[bestChar]) {
      switchPlayer(bestChar, true);
    }
  }

  // URL hash state sync
  function readHashState() {
    const h = window.location.hash.replace(/^#/, "");
    if (!h) return false;
    const params = new URLSearchParams(h);
    if (params.get("year")) {
      const y = params.get("year");
      state.year = y === "all" ? "all" : Number(y);
    }
    if (params.get("from")) state.from = params.get("from");
    if (params.get("to")) state.to = params.get("to");
    if (params.get("unit")) state.unit = params.get("unit");
    return true;
  }

  function writeHashState() {
    const params = new URLSearchParams();
    params.set("year", String(state.year));
    params.set("from", state.from);
    params.set("to", state.to);
    params.set("unit", state.unit);
    history.replaceState(null, "", "#" + params.toString());
  }

  // Theme setup
  function applyTheme() {
    document.documentElement.setAttribute("data-theme", state.theme);
    const btn = document.getElementById("btnTheme");
    btn.textContent = state.theme === "dark" ? "TEMA: ESCURO" : "TEMA: CLARO";
    localStorage.setItem("wurm_fin_theme", state.theme);
  }

  function cssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  // Populate category filter select
  function initCategoryFilter() {
    const sel = document.getElementById("fltCategory");
    Object.keys(CATEGORIES).forEach((code) => {
      const opt = document.createElement("option");
      opt.value = code;
      opt.textContent = `CAT: ${CATEGORIES[code].toUpperCase()}`;
      sel.appendChild(opt);
    });
  }

  function daysBetweenDates(ymdA, ymdB) {
    const tA = new Date(ymdA.slice(0, 10) + "T12:00:00").getTime();
    const tB = new Date(ymdB.slice(0, 10) + "T12:00:00").getTime();
    return Math.round((tB - tA) / 86400000);
  }

  function addOneCalendarYear(isoStr) {
    const yr = Number(isoStr.slice(0, 4)) + 1;
    const mo = Number(isoStr.slice(5, 7));
    const dy = Number(isoStr.slice(8, 10));
    const maxDay = new Date(yr, mo, 0).getDate();
    const clampedDay = Math.min(dy, maxDay);
    return `${String(yr).padStart(4, "0")}-${String(mo).padStart(2, "0")}-${String(clampedDay).padStart(2, "0")}${isoStr.slice(10)}`;
  }

  function opSummaryJS(r) {
    if (!r) return null;
    return {
      iron: r.iron,
      fmt: r.fmt,
      delta_iron: r.delta_iron,
      delta_fmt: r.delta_fmt,
      abs_delta_iron: Math.abs(r.delta_iron),
      abs_delta_fmt: fmtWurmPlain(Math.abs(r.delta_iron)),
      iso: r.iso,
      ts: r.ts,
      date: r.date,
      line_type: r.line_type,
      category: r.category,
      category_label: r.category_label,
      explained: r.explained,
      context: r.context,
    };
  }

  // Compute all-time career milestones, Gold progression ladder (1g..Ng), and annual turnover
  function computeCareerMilestones(records) {
    if (!records || !records.length) return null;

    const firstRec = records[0];
    const lastRec = records[records.length - 1];
    const startDate = firstRec.date;

    // 1. Gold Progression Ladder
    const goldMilestones = [];
    let highestGold = 0;
    let prevGoldDate = startDate;

    for (const r of records) {
      const gFloor = Math.floor(r.iron / 1000000);
      if (gFloor > highestGold) {
        const multiJump = gFloor - highestGold > 1;
        for (let k = highestGold + 1; k <= gFloor; k++) {
          const dStart = Math.max(0, daysBetweenDates(startDate, r.date));
          const dPrev = Math.max(0, daysBetweenDates(prevGoldDate, r.date));
          goldMilestones.push({
            gold: k,
            target_iron: k * 1000000,
            iron: r.iron,
            fmt: r.fmt,
            iso: r.iso,
            ts: r.ts,
            date: r.date,
            delta_iron: r.delta_iron,
            delta_fmt: r.delta_fmt,
            category: r.category,
            category_label: r.category_label,
            context: r.context,
            days_from_start: dStart,
            days_from_prev: dPrev,
            multi_jump: multiJump,
          });
          prevGoldDate = r.date;
        }
        highestGold = gFloor;
      }
    }

    // 2. All-Time High (ATH)
    let athRec = firstRec;
    for (const r of records) {
      if (r.iron > athRec.iron) athRec = r;
    }
    const ddIron = Math.max(0, athRec.iron - lastRec.iron);
    const ddPct = athRec.iron > 0 ? (ddIron / athRec.iron) * 100 : 0;
    const ath = {
      iron: athRec.iron,
      fmt: athRec.fmt,
      iso: athRec.iso,
      ts: athRec.ts,
      date: athRec.date,
      category_label: athRec.category_label,
      context: athRec.context,
      dd_from_ath_iron: ddIron,
      dd_from_ath_fmt: fmtWurmPlain(ddIron),
      dd_from_ath_pct: ddPct,
      is_at_ath: ddIron === 0,
    };

    // 3. Historical Low After 1st Year of Gameplay
    const cutoffIso = addOneCalendarYear(firstRec.iso);
    const cutoffDate = cutoffIso.slice(0, 10);
    const eligiblePostY1 = records.filter((r) => r.iso >= cutoffIso);
    let lowAfterYear1;
    if (eligiblePostY1.length > 0) {
      let lowRec = eligiblePostY1[0];
      for (const r of eligiblePostY1) {
        if (r.iron < lowRec.iron) lowRec = r;
      }
      lowAfterYear1 = {
        eligible: true,
        cutoff_iso: cutoffIso,
        cutoff_date: cutoffDate,
        iron: lowRec.iron,
        fmt: lowRec.fmt,
        iso: lowRec.iso,
        ts: lowRec.ts,
        date: lowRec.date,
        category_label: lowRec.category_label,
        context: lowRec.context,
        days_until_eligible: 0,
      };
    } else {
      const daysRem = Math.max(1, daysBetweenDates(lastRec.date, cutoffDate));
      lowAfterYear1 = {
        eligible: false,
        cutoff_iso: cutoffIso,
        cutoff_date: cutoffDate,
        iron: null,
        fmt: null,
        iso: null,
        ts: null,
        date: null,
        category_label: null,
        context: null,
        days_until_eligible: daysRem,
      };
    }

    // 4. Largest Inflow & 5. Max Movement
    const ops = records.slice(1);
    let singleIn = null;
    let directIn = null;
    let maxAbsOp = null;
    let maxDirectAbsOp = null;
    const dailyMap = new Map();

    for (const r of ops) {
      if (r.delta_iron === 0) continue;
      const absD = Math.abs(r.delta_iron);

      if (r.delta_iron > 0) {
        if (!singleIn || r.delta_iron > singleIn.delta_iron) singleIn = r;
        if (r.line_type !== "balances" && (!directIn || r.delta_iron > directIn.delta_iron)) directIn = r;
      }
      if (!maxAbsOp || absD > Math.abs(maxAbsOp.delta_iron)) maxAbsOp = r;
      if (r.line_type !== "balances" && (!maxDirectAbsOp || absD > Math.abs(maxDirectAbsOp.delta_iron))) {
        maxDirectAbsOp = r;
      }

      if (!dailyMap.has(r.date)) {
        dailyMap.set(r.date, { date: r.date, in_iron: 0, out_iron: 0, ops: 0, in_ops: 0 });
      }
      const b = dailyMap.get(r.date);
      b.ops++;
      if (r.delta_iron > 0) {
        b.in_iron += r.delta_iron;
        b.in_ops++;
      } else {
        b.out_iron += absD;
      }
    }

    let bestInDay = null;
    let peakTurnoverDay = null;
    const sortedDates = Array.from(dailyMap.keys()).sort();
    for (const d of sortedDates) {
      const b = dailyMap.get(d);
      const turnover = b.in_iron + b.out_iron;
      if (b.in_iron > 0 && (!bestInDay || b.in_iron > bestInDay.in_iron)) {
        bestInDay = {
          date: d,
          in_iron: b.in_iron,
          in_fmt: fmtWurmPlain(b.in_iron, true),
          ops: b.in_ops,
        };
      }
      if (!peakTurnoverDay || turnover > peakTurnoverDay.turnover_iron) {
        peakTurnoverDay = {
          date: d,
          turnover_iron: turnover,
          turnover_fmt: fmtWurmPlain(turnover),
          in_iron: b.in_iron,
          out_iron: b.out_iron,
          net_iron: b.in_iron - b.out_iron,
          ops: b.ops,
        };
      }
    }

    // 6. Annual Summary & Career Totals
    const yearsSet = new Set(records.map((r) => r.year));
    const years = Array.from(yearsSet).sort((a, b) => a - b);
    const annualSummary = [];
    let prevYearClosingRec = null;
    let totalIn = 0;
    let totalOut = 0;
    let totalOps = 0;

    for (const yr of years) {
      const sub = records.filter((r) => r.year === yr);
      const openingIron = prevYearClosingRec ? prevYearClosingRec.iron : sub[0].iron;
      const closingIron = sub[sub.length - 1].iron;
      let grossIn = 0;
      let grossOut = 0;
      let yrOps = 0;
      let peakRec = sub[0];

      for (const r of sub) {
        if (r.delta_iron > 0) {
          grossIn += r.delta_iron;
          yrOps++;
        } else if (r.delta_iron < 0) {
          grossOut += Math.abs(r.delta_iron);
          yrOps++;
        }
        if (r.iron > peakRec.iron) peakRec = r;
      }

      const turnoverIron = grossIn + grossOut;
      const netIron = closingIron - openingIron;
      totalIn += grossIn;
      totalOut += grossOut;
      totalOps += yrOps;

      annualSummary.push({
        year: yr,
        ops: yrOps,
        records_count: sub.length,
        opening_iron: openingIron,
        closing_iron: closingIron,
        gross_in: grossIn,
        gross_out: grossOut,
        turnover_iron: turnoverIron,
        net_iron: netIron,
        peak_iron: peakRec.iron,
        peak_date: peakRec.date,
      });
      prevYearClosingRec = sub[sub.length - 1];
    }

    const careerDays = Math.max(1, daysBetweenDates(firstRec.date, lastRec.date) + 1);
    const careerTotals = {
      first_date: firstRec.date,
      last_date: lastRec.date,
      career_days: careerDays,
      ops: totalOps,
      records_count: records.length,
      opening_iron: firstRec.iron,
      closing_iron: lastRec.iron,
      gross_in: totalIn,
      gross_out: totalOut,
      turnover_iron: totalIn + totalOut,
      net_iron: lastRec.iron - firstRec.iron,
      peak_iron: athRec.iron,
      peak_date: athRec.date,
    };

    return {
      gold_milestones: goldMilestones,
      ath,
      low_after_year1: lowAfterYear1,
      max_inflow: { single: opSummaryJS(singleIn), direct: opSummaryJS(directIn), best_day: bestInDay },
      max_movement: { max_abs_op: opSummaryJS(maxAbsOp), max_direct_abs_op: opSummaryJS(maxDirectAbsOp), peak_turnover_day: peakTurnoverDay },
      annual_summary: annualSummary,
      career_totals: careerTotals,
    };
  }

  function syncYearStripUI() {
    document.querySelectorAll("#yearStrip .t-btn").forEach((b) => {
      const y = b.dataset.year === "all" ? "all" : Number(b.dataset.year);
      b.classList.toggle("active", y === state.year);
    });
  }

  function rebuildYearStrip() {
    const strip = document.getElementById("yearStrip");
    if (!strip) return;
    const yearsDesc = ALL_RECORDS.length
      ? Array.from(new Set(ALL_RECORDS.map((r) => r.year))).sort((a, b) => b - a)
      : [2026, 2025, 2024];
    strip.innerHTML =
      yearsDesc.map((yr) => `<button type="button" class="t-btn" data-year="${yr}">${yr}</button>`).join("") +
      `<button type="button" class="t-btn" data-year="all">ALL</button>`;
    strip.querySelectorAll(".t-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const y = btn.dataset.year;
        state.year = y === "all" ? "all" : Number(y);
        state.highlightIso = null;
        syncYearStripUI();
        applyPreset("ALL");
      });
    });
    syncYearStripUI();
  }

  function focusMilestone(dateStr, isoStr = null, padDays = 3) {
    if (!dateStr || !ALL_RECORDS.length) return;
    const bounds = yearBounds("all");
    state.year = "all";
    syncYearStripUI();
    let d1 = shiftDate(dateStr, -padDays);
    let d2 = shiftDate(dateStr, padDays);
    if (d1 < bounds.min) d1 = bounds.min;
    if (d2 > bounds.max) d2 = bounds.max;
    state.from = d1;
    state.to = d2;
    state.highlightIso = isoStr;

    // Ensure Blotter filters don't hide the highlighted operation
    if (isoStr) {
      document.getElementById("fltCategory").value = "ALL";
      document.getElementById("fltExplained").value = "all";
      document.getElementById("fltMin").value = "0";
      document.getElementById("fltSearch").value = "";
      const targetRec = ALL_RECORDS.find((r) => r.iso === isoStr);
      if (targetRec && targetRec.delta_iron === 0) {
        document.getElementById("fltDir").value = "all";
      } else if (document.getElementById("fltDir").value !== "all") {
        document.getElementById("fltDir").value = "nonzero";
      }
    }
    syncInputsAndRefresh();
  }

  // Compute financial metrics for an arbitrary [fromDate, toDate] range
  function computePeriodMetrics(fromDate, toDate) {
    if (!ALL_RECORDS.length) {
      const dummy = { ts: "—", date: fromDate, iso: fromDate + "T00:00:00", iron: 0, delta_iron: 0, delta_fmt: "0i" };
      return {
        fromDate, toDate, days: 1, prevBefore: null, inRange: [],
        openingRec: dummy, closingRec: dummy, openingIron: 0, closingIron: 0,
        netIron: 0, pct: 0, avgDaily: 0, grossIn: 0, grossOut: 0, countIn: 0, countOut: 0,
        peakRec: dummy, lowRec: dummy, maxDdIron: 0, maxDdPct: 0, explainedPct: 100,
        blindGapsCount: 0, blindGapsNet: 0,
      };
    }
    let prevBefore = null;
    const inRange = [];
    for (const r of ALL_RECORDS) {
      if (r.date < fromDate) {
        prevBefore = r;
      } else if (r.date <= toDate) {
        inRange.push(r);
      }
    }

    const openingRec = prevBefore || inRange[0] || ALL_RECORDS[0];
    const closingRec = inRange.length ? inRange[inRange.length - 1] : openingRec;
    const openingIron = openingRec.iron;
    const closingIron = closingRec.iron;
    const netIron = closingIron - openingIron;
    const pct = openingIron > 0 ? (netIron / openingIron) * 100 : 0;
    const days = daysInclusive(fromDate, toDate);
    const avgDaily = netIron / days;

    let grossIn = 0;
    let grossOut = 0;
    let countIn = 0;
    let countOut = 0;
    let peakRec = openingRec;
    let lowRec = openingRec;

    // Max drawdown calculation across period trajectory
    let runningPeak = openingIron;
    let maxDdIron = 0;
    let maxDdPct = 0;

    let explainedVol = 0;
    let totalVol = 0;
    let blindGapsCount = 0;
    let blindGapsNet = 0;

    for (const r of inRange) {
      if (r.delta_iron > 0) {
        grossIn += r.delta_iron;
        countIn++;
      } else if (r.delta_iron < 0) {
        grossOut += Math.abs(r.delta_iron);
        countOut++;
      }
      if (r.iron > peakRec.iron) peakRec = r;
      if (r.iron < lowRec.iron) lowRec = r;

      if (r.iron > runningPeak) runningPeak = r.iron;
      const dd = runningPeak - r.iron;
      if (dd > maxDdIron) {
        maxDdIron = dd;
        maxDdPct = runningPeak > 0 ? (dd / runningPeak) * 100 : 0;
      }

      const absD = Math.abs(r.delta_iron);
      totalVol += absD;
      if (r.explained) explainedVol += absD;
      if (r.line_type === "balances" && r.gap_sec >= 86400 && r.delta_iron !== 0) {
        blindGapsCount++;
        blindGapsNet += r.delta_iron;
      }
    }

    const explainedPct = totalVol > 0 ? (explainedVol / totalVol) * 100 : 100;

    return {
      fromDate,
      toDate,
      days,
      prevBefore,
      inRange,
      openingRec,
      closingRec,
      openingIron,
      closingIron,
      netIron,
      pct,
      avgDaily,
      grossIn,
      grossOut,
      countIn,
      countOut,
      peakRec,
      lowRec,
      maxDdIron,
      maxDdPct,
      explainedPct,
      blindGapsCount,
      blindGapsNet,
    };
  }

  // Canvas helpers
  function setupHiDPICanvas(canvas) {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(10, Math.floor(rect.width));
    const h = Math.max(10, Math.floor(rect.height));
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }

  // =========================================================================
  // 1. PRIMARY STEP-EQUITY CHART + CROSSHAIR + DRAG ZOOM
  // =========================================================================
  let equityGeometry = null;
  let equityHoverIdx = null;
  let chartHitTargets = [];
  let hoveredHitTarget = null;
  let dragZoomStart = null;
  let dragZoomCurrent = null;

  function buildStepPoints(metrics) {
    const pts = [];
    if (metrics.prevBefore) {
      pts.push({
        tMs: new Date(metrics.fromDate + "T00:00:00").getTime(),
        iron: metrics.prevBefore.iron,
        isAnchor: true,
        rec: {
          ts: `${metrics.fromDate} 00:00:00 (Abertura)`,
          date: metrics.fromDate,
          iron: metrics.prevBefore.iron,
          delta_iron: 0,
          delta_fmt: "Abertura",
          category_label: "Saldo Anterior Herdado",
          context: `Herdado de ${metrics.prevBefore.ts}`,
          explained: true,
        },
      });
    }
    for (const r of metrics.inRange) {
      pts.push({
        tMs: new Date(r.iso).getTime(),
        iron: r.iron,
        isAnchor: false,
        rec: r,
      });
    }
    if (pts.length && metrics.closingRec.date < metrics.toDate) {
      pts.push({
        tMs: new Date(metrics.toDate + "T23:59:59").getTime(),
        iron: metrics.closingRec.iron,
        isAnchor: true,
        rec: {
          ts: `${metrics.toDate} 23:59:59 (Fechamento)`,
          date: metrics.toDate,
          iron: metrics.closingRec.iron,
          delta_iron: 0,
          delta_fmt: "0i",
          category_label: "Fechamento do Período",
          context: "Saldo mantido até o fim da janela",
          explained: true,
        },
      });
    }
    return pts;
  }

  function getActiveAuxKeys() {
    if (!ALL_AUX || !ALL_AUX.has_data) return [];
    const keys = [];
    if (state.auxChart.marks) keys.push("marks");
    if (state.auxChart.rift) keys.push("rift");
    if (state.auxChart.jackal && ALL_AUX.has_jackal) keys.push("jackal");
    return keys;
  }

  function findAuxAtIso(targetIso) {
    if (!ALL_AUX || !ALL_AUX.snapshots || !ALL_AUX.snapshots.length) return null;
    const snaps = ALL_AUX.snapshots;
    let chosen = null;
    for (let i = 0; i < snaps.length; i++) {
      if (snaps[i].iso <= targetIso) chosen = snaps[i];
      else break;
    }
    return chosen || snaps[0];
  }

  function renderAuxTopbarAndToggles() {
    const sep = document.getElementById("hdrAuxSep");
    const strip = document.getElementById("hdrAuxStrip");
    const chartStrip = document.getElementById("auxChartStrip");
    const hasData = Boolean(ALL_AUX && ALL_AUX.has_data);

    if (sep) sep.hidden = !hasData;
    if (strip) strip.hidden = !hasData;
    if (chartStrip) chartStrip.hidden = !hasData;
    if (!hasData) return;

    const lat = ALL_AUX.latest || { marks: 0, rift: 0, jackal: 0 };
    document.getElementById("hdrAuxMarks").textContent = (lat.marks || 0).toLocaleString("pt-BR");
    document.getElementById("hdrAuxRift").textContent = (lat.rift || 0).toLocaleString("pt-BR");
    document.getElementById("hdrAuxJackal").textContent = (lat.jackal || 0).toLocaleString("pt-BR");

    const chipJackal = document.getElementById("hdrChipJackal");
    const btnJackal = document.getElementById("btnChartJackal");
    if (chipJackal) chipJackal.hidden = !ALL_AUX.has_jackal;
    if (btnJackal) btnJackal.hidden = !ALL_AUX.has_jackal;

    document.querySelectorAll("[data-aux]").forEach((el) => {
      const k = el.dataset.aux;
      el.classList.toggle("active", Boolean(state.auxChart[k]));
    });
  }

  function toggleAuxSeries(key) {
    if (!key || !(key in state.auxChart)) return;
    state.auxChart[key] = !state.auxChart[key];
    saveAuxChartState();

    // If turning ON a currency whose non-zero snapshots fall outside the current [from, to] window
    // (e.g. stale URL hash ending before Jackal started), auto-expand window to include latest data!
    if (state.auxChart[key] && ALL_AUX && ALL_AUX.snapshots && ALL_AUX.peaks && ALL_AUX.peaks[key] > 0) {
      const visNonZero = ALL_AUX.snapshots.some(
        (s) => s.date >= state.from && s.date <= state.to && (s[key] || 0) > 0
      );
      if (!visNonZero) {
        const bounds = yearBounds("all");
        const nonZeroSnaps = ALL_AUX.snapshots.filter((s) => (s[key] || 0) > 0);
        if (nonZeroSnaps.length) {
          if (nonZeroSnaps[0].date < state.from) state.from = nonZeroSnaps[0].date;
          if (bounds.max > state.to) state.to = bounds.max;
          syncInputsAndRefresh();
          return;
        }
      }
    }

    renderAuxTopbarAndToggles();
    if (latestMetrics) {
      drawEquityChart(latestMetrics);
      if (state.breakdownTab === "aux") renderBreakdownPanel(latestMetrics);
    }
  }

  function focusAuxPoint(key, dateStr, isoStr = null) {
    if (!dateStr || !ALL_RECORDS.length) return;
    if (key && key in state.auxChart) {
      state.auxChart[key] = true;
      saveAuxChartState();
    }
    state.auxHighlightDate = dateStr;
    state.highlightIso = isoStr || null;
    state.breakdownTab = "aux";
    document.querySelectorAll("#breakdownTabs .t-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === "aux");
    });

    const curDays = daysInclusive(state.from, state.to);
    if (curDays > 16 || dateStr < state.from || dateStr > state.to) {
      const bounds = yearBounds("all");
      state.year = "all";
      syncYearStripUI();
      let d1 = shiftDate(dateStr, -7);
      let d2 = shiftDate(dateStr, 7);
      if (d1 < bounds.min) d1 = bounds.min;
      if (d2 > bounds.max) d2 = bounds.max;
      state.from = d1;
      state.to = d2;
    }
    syncInputsAndRefresh();
  }

  function updateEquityHud(rec) {
    if (!rec) return;
    document.getElementById("hudTs").textContent = fmtDateTimeBR(rec.ts);
    document.getElementById("hudBal").innerHTML = fmtWurmHTML(rec.iron);
    const dEl = document.getElementById("hudDelta");
    dEl.textContent = rec.delta_fmt || fmtWurmPlain(rec.delta_iron, true);
    dEl.className = "hud-v " + (rec.delta_iron > 0 ? "pos" : rec.delta_iron < 0 ? "neg" : "");
    document.getElementById("hudCat").textContent = rec.category_label || rec.category || "—";
    document.getElementById("hudCtx").textContent = fmtDateTimeBR(rec.context || "—");

    const auxField = document.getElementById("hudAuxField");
    const auxVal = document.getElementById("hudAuxVal");
    const activeAux = getActiveAuxKeys();
    if (auxField && auxVal) {
      if (activeAux.length > 0) {
        const refIso = rec.iso || `${rec.date}T23:59:59`;
        const snap = findAuxAtIso(refIso);
        if (snap) {
          const parts = [];
          if (activeAux.includes("marks")) parts.push(`<span class="c-marks">MKS ${snap.marks.toLocaleString("pt-BR")}</span>`);
          if (activeAux.includes("rift")) parts.push(`<span class="c-rift">RIFT ${snap.rift.toLocaleString("pt-BR")}</span>`);
          if (activeAux.includes("jackal")) parts.push(`<span class="c-jackal">JKL ${snap.jackal.toLocaleString("pt-BR")}</span>`);
          auxVal.innerHTML = parts.join(" · ");
          auxField.hidden = false;
        } else {
          auxField.hidden = true;
        }
      } else {
        auxField.hidden = true;
      }
    }
  }

  function drawEquityChart(metrics) {
    const canvas = document.getElementById("equityCanvas");
    const { ctx, w, h } = setupHiDPICanvas(canvas);
    ctx.clearRect(0, 0, w, h);

    if (!ALL_RECORDS.length) {
      ctx.fillStyle = cssVar("--amber");
      ctx.font = 'bold 13px "JetBrains Mono", Consolas, monospace';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("NENHUM DADO CARREGADO — CLIQUE EM [ABRIR PASTA WURM] NO TOPO", w / 2, h / 2 - 10);
      ctx.fillStyle = cssVar("--muted");
      ctx.font = '11px "JetBrains Mono", Consolas, monospace';
      ctx.fillText("Selecione a pasta 'Wurm Online\\gamedata\\players' (ou a pasta 'logs' do seu char)", w / 2, h / 2 + 12);
      return;
    }

    const pts = buildStepPoints(metrics);
    if (!pts.length) return;

    chartHitTargets = [];
    const placedBoxes = [];
    const activeAux = getActiveAuxKeys();
    const padL = activeAux.length >= 1 ? 54 : 12;
    const padR = 68;
    const padT = 14;
    const padB = 22;
    const plotW = Math.max(10, w - padL - padR);
    const plotH = Math.max(10, h - padT - padB);

    const minT = pts[0].tMs;
    const maxT = Math.max(minT + 1000, pts[pts.length - 1].tMs);

    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of pts) {
      const v = ironToUnit(p.iron);
      if (v < minY) minY = v;
      if (v > maxY) maxY = v;
    }
    if (minY === maxY) {
      minY -= 1;
      maxY += 1;
    }
    const yMargin = (maxY - minY) * 0.08;
    minY = Math.max(0, minY - yMargin);
    maxY = maxY + yMargin;

    const xOf = (t) => padL + ((t - minT) / (maxT - minT)) * plotW;
    const yOf = (iron) => {
      const v = ironToUnit(iron);
      return padT + plotH - ((v - minY) / (maxY - minY)) * plotH;
    };

    equityGeometry = { pts, padL, padR, padT, padB, plotW, plotH, minT, maxT, minY, maxY, xOf, yOf, metrics };

    const gridColor = cssVar("--grid-line");
    const mutedColor = cssVar("--muted");
    const upColor = cssVar("--up");
    const downColor = cssVar("--down");
    const amberColor = cssVar("--amber");

    // Horizontal gridlines & right Y-axis labels
    ctx.strokeStyle = gridColor;
    ctx.lineWidth = 1;
    ctx.fillStyle = mutedColor;
    ctx.font = '10px "JetBrains Mono", Consolas, monospace';
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";

    const yTicks = 5;
    for (let i = 0; i <= yTicks; i++) {
      const val = minY + ((maxY - minY) * i) / yTicks;
      const y = Math.round(padT + plotH - (plotH * i) / yTicks) + 0.5;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();
      ctx.fillText(fmtAxisUnit(val), padL + plotW + 6, y);
    }

    // Vertical gridlines & bottom X-axis date labels
    const xTicks = Math.min(7, Math.max(2, Math.floor(plotW / 120)));
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    for (let i = 0; i <= xTicks; i++) {
      const t = minT + ((maxT - minT) * i) / xTicks;
      const x = Math.round(xOf(t)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(x, padT);
      ctx.lineTo(x, padT + plotH);
      ctx.stroke();
      const dStr = new Date(t).toISOString().slice(0, 10);
      ctx.fillText(fmtDateBR(dStr).slice(0, 5), x, padT + plotH + 6);
    }

    // Opening balance dashed reference line
    const openY = Math.round(yOf(metrics.openingIron)) + 0.5;
    ctx.save();
    ctx.strokeStyle = mutedColor;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(padL, openY);
    ctx.lineTo(padL + plotW, openY);
    ctx.stroke();
    ctx.restore();

    // Build step-after path coordinates
    const isPositive = metrics.netIron >= 0;
    const strokeCol = isPositive ? upColor : downColor;
    const fillCol = isPositive ? cssVar("--up-bg") : cssVar("--down-bg");

    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const x = xOf(pts[i].tMs);
      const y = yOf(pts[i].iron);
      if (i === 0) {
        ctx.moveTo(x, y);
      } else {
        const prevY = yOf(pts[i - 1].iron);
        ctx.lineTo(x, prevY);
        ctx.lineTo(x, y);
      }
    }

    // Stroke step curve
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Fill area under step curve
    ctx.lineTo(xOf(pts[pts.length - 1].tMs), padT + plotH);
    ctx.lineTo(xOf(pts[0].tMs), padT + plotH);
    ctx.closePath();
    ctx.fillStyle = fillCol;
    ctx.fill();

    // High-Contrast Secondary Wallets Step-After Overlay + Clickable Peak Callouts
    const auxScales = {};
    if (activeAux.length > 0 && ALL_AUX && ALL_AUX.snapshots && ALL_AUX.snapshots.length) {
      const snaps = ALL_AUX.snapshots;
      let prevSnap = null;
      const inWinSnaps = [];
      for (const s of snaps) {
        if (s.date < metrics.fromDate) prevSnap = s;
        else if (s.date <= metrics.toDate) inWinSnaps.push(s);
      }

      const auxPts = [];
      const openSnap = prevSnap || inWinSnaps[0] || snaps[0];
      auxPts.push({ tMs: minT, snap: openSnap, isAnchor: true });
      for (const s of inWinSnaps) {
        const tm = new Date(s.iso).getTime();
        if (tm >= minT && tm <= maxT) auxPts.push({ tMs: tm, snap: s, isAnchor: false });
      }
      const closeSnap = inWinSnaps.length ? inWinSnaps[inWinSnaps.length - 1] : openSnap;
      if (auxPts[auxPts.length - 1].tMs < maxT) {
        auxPts.push({ tMs: maxT, snap: closeSnap, isAnchor: true });
      }

      const auxColors = {
        marks: cssVar("--aux-marks") || "#c084fc",
        rift: cssVar("--aux-rift") || "#00e5ff",
        jackal: cssVar("--aux-jackal") || "#ff4d94",
      };
      const auxShort = { marks: "MKS", rift: "RIFT", jackal: "JKL" };
      const deltaField = { marks: "d_marks", rift: "d_rift", jackal: "d_jackal" };
      const panelBg = cssVar("--panel");
      const isDark = state.theme !== "light";
      const haloCol = isDark ? "rgba(11, 13, 16, 0.78)" : "rgba(255, 255, 255, 0.82)";

      const multiMode = activeAux.length > 1;
      const topPadAux = padT + 10;
      const botPadAux = padT + plotH - 5;
      const usableAuxH = Math.max(12, botPadAux - topPadAux);

      for (const key of activeAux) {
        let rawMin = Infinity;
        let rawMax = -Infinity;
        let peakPt = null;

        for (const p of auxPts) {
          const val = p.snap[key] || 0;
          if (val < rawMin) rawMin = val;
          if (val > rawMax) {
            rawMax = val;
            peakPt = p;
          }
        }
        // Prefer an actual non-anchor snapshot inside the window for the peak target
        for (const s of inWinSnaps) {
          if ((s[key] || 0) === rawMax && rawMax > 0) {
            peakPt = { tMs: new Date(s.iso).getTime(), snap: s, isAnchor: false };
            break;
          }
        }

        if (rawMin === Infinity) {
          rawMin = 0;
          rawMax = 100;
        }
        let kMin = multiMode ? 0 : rawMin;
        let kMax = rawMax;
        if (kMin === kMax) {
          kMin = Math.max(0, kMin - 10);
          kMax = kMax + 10;
        } else if (!multiMode) {
          const padV = (kMax - kMin) * 0.08;
          kMin = Math.max(0, kMin - padV);
          kMax = kMax + padV;
        }

        const yAux = (val) => botPadAux - ((val - kMin) / Math.max(1, kMax - kMin)) * usableAuxH;
        auxScales[key] = { yAux, color: auxColors[key], tag: auxShort[key], rawMin, rawMax, kMin, kMax };

        // Build path once, draw contrast halo underneath + crisp dashed line on top
        ctx.save();
        ctx.beginPath();
        for (let i = 0; i < auxPts.length; i++) {
          const x = xOf(auxPts[i].tMs);
          const y = yAux(auxPts[i].snap[key] || 0);
          if (i === 0) ctx.moveTo(x, y);
          else {
            ctx.lineTo(x, yAux(auxPts[i - 1].snap[key] || 0));
            ctx.lineTo(x, y);
          }
        }
        ctx.strokeStyle = haloCol;
        ctx.lineWidth = 3.4;
        ctx.stroke();

        ctx.strokeStyle = auxColors[key];
        ctx.lineWidth = 1.85;
        ctx.globalAlpha = 0.96;
        ctx.setLineDash([5, 3]);
        ctx.stroke();
        ctx.restore();

        // Draw clickable change vertices (where value actually changed!)
        const dKey = deltaField[key];
        for (const s of inWinSnaps) {
          if (!s[dKey]) continue;
          const vx = Math.round(xOf(new Date(s.iso).getTime())) + 0.5;
          const vy = Math.round(yAux(s[key] || 0)) + 0.5;
          if (vx < padL || vx > padL + plotW) continue;

          ctx.fillStyle = haloCol;
          ctx.beginPath();
          ctx.arc(vx, vy, 4.2, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = auxColors[key];
          ctx.beginPath();
          ctx.arc(vx, vy, 2.8, 0, Math.PI * 2);
          ctx.fill();

          chartHitTargets.push({
            kind: "aux_vertex",
            auxKey: key,
            cx: vx,
            cy: vy,
            x1: vx - 7,
            y1: vy - 7,
            x2: vx + 7,
            y2: vy + 7,
            tMs: new Date(s.iso).getTime(),
            date: s.date,
            iso: s.iso,
            val: s[key] || 0,
            label: `${auxShort[key]} ${(s[key] || 0).toLocaleString("pt-BR")}`,
          });
        }

        // Draw prominent Clickable Peak Callout Pill (▲ JKL 4.903 / ▲ RIFT 3.596 / ▲ MKS 40.500)
        if (peakPt && rawMax > 0) {
          const px = Math.round(xOf(peakPt.tMs)) + 0.5;
          const py = Math.round(yAux(rawMax)) + 0.5;
          const pText = `▲ ${auxShort[key]} ${rawMax.toLocaleString("pt-BR")}`;
          ctx.font = 'bold 9.5px "JetBrains Mono", Consolas, monospace';
          const bw = Math.ceil(ctx.measureText(pText).width + 10);
          const bh = 14;
          const offsets = [-20, 8, -35, 23, -50];
          const bx = Math.max(padL + 1, Math.min(padL + plotW - bw - 1, Math.round(px - bw / 2)));
          let by = Math.max(padT + 2, Math.min(padT + plotH - bh - 2, Math.round(py + offsets[0])));

          for (const off of offsets) {
            const candY = Math.max(padT + 2, Math.min(padT + plotH - bh - 2, Math.round(py + off)));
            const overlaps = placedBoxes.some(
              (b) => !(bx + bw + 3 < b.x1 || bx - 3 > b.x2 || candY + bh + 2 < b.y1 || candY - 2 > b.y2)
            );
            if (!overlaps) {
              by = candY;
              break;
            }
          }
          placedBoxes.push({ x1: bx, x2: bx + bw, y1: by, y2: by + bh });

          ctx.save();
          ctx.strokeStyle = auxColors[key];
          ctx.lineWidth = 1;
          ctx.setLineDash([2, 2]);
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px, by < py ? by + bh : by);
          ctx.stroke();
          ctx.restore();

          ctx.fillStyle = auxColors[key];
          ctx.beginPath();
          ctx.arc(px, py, 3.6, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = panelBg;
          ctx.fillRect(bx, by, bw, bh);
          ctx.strokeStyle = auxColors[key];
          ctx.lineWidth = 1.2;
          ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
          ctx.fillStyle = auxColors[key];
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(pText, bx + bw / 2, by + bh / 2 + 0.5);

          chartHitTargets.unshift({
            kind: "aux_peak",
            auxKey: key,
            cx: px,
            cy: py,
            x1: bx,
            y1: by,
            x2: bx + bw,
            y2: by + bh,
            tMs: peakPt.tMs,
            date: peakPt.snap.date,
            iso: peakPt.snap.iso,
            val: rawMax,
            label: pText,
          });

          // If closing value is > 0 and visually far from the peak, also label the current end value!
          const closeVal = closeSnap[key] || 0;
          const endX = Math.round(xOf(maxT)) + 0.5;
          const endY = Math.round(yAux(closeVal)) + 0.5;
          if (closeVal > 0 && closeVal !== rawMax && Math.abs(endX - px) > 64) {
            const cText = `${auxShort[key]} ${closeVal.toLocaleString("pt-BR")}`;
            const cbw = Math.ceil(ctx.measureText(cText).width + 8);
            const cbh = 13;
            const cbx = Math.max(padL + 1, Math.min(padL + plotW - cbw - 1, endX - cbw));
            let cby = Math.max(padT + 2, Math.min(padT + plotH - cbh - 2, Math.round(endY - 17)));
            const cOverlap = placedBoxes.some(
              (b) => !(cbx + cbw + 2 < b.x1 || cbx - 2 > b.x2 || cby + cbh + 2 < b.y1 || cby - 2 > b.y2)
            );
            if (!cOverlap) {
              placedBoxes.push({ x1: cbx, x2: cbx + cbw, y1: cby, y2: cby + cbh });
              ctx.fillStyle = panelBg;
              ctx.fillRect(cbx, cby, cbw, cbh);
              ctx.strokeStyle = auxColors[key];
              ctx.lineWidth = 1;
              ctx.strokeRect(cbx + 0.5, cby + 0.5, cbw - 1, cbh - 1);
              ctx.fillStyle = auxColors[key];
              ctx.fillText(cText, cbx + cbw / 2, cby + cbh / 2 + 0.5);

              chartHitTargets.push({
                kind: "aux_end",
                auxKey: key,
                cx: endX,
                cy: endY,
                x1: cbx,
                y1: cby,
                x2: cbx + cbw,
                y2: cby + cbh,
                tMs: new Date(closeSnap.iso).getTime(),
                date: closeSnap.date,
                iso: closeSnap.iso,
                val: closeVal,
                label: cText,
              });
            }
          }
        }
      }

      // Left-side axis with REAL values (never vague percentages!)
      ctx.save();
      ctx.font = 'bold 9.5px "JetBrains Mono", Consolas, monospace';
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      if (!multiMode) {
        const onlyKey = activeAux[0];
        const sc = auxScales[onlyKey];
        ctx.fillStyle = sc.color;
        [0, 0.5, 1].forEach((frac) => {
          const v = Math.max(0, Math.round(sc.kMin + (sc.kMax - sc.kMin) * frac));
          const y = Math.round(botPadAux - usableAuxH * frac);
          ctx.fillText(v.toLocaleString("pt-BR"), padL - 5, y);
        });
      } else {
        // Show each active currency's exact window maximum stacked cleanly at top-left + 0 at bottom-left
        activeAux.forEach((key, idx) => {
          const sc = auxScales[key];
          ctx.fillStyle = sc.color;
          ctx.fillText(Math.round(sc.rawMax).toLocaleString("pt-BR"), padL - 5, topPadAux + idx * 12);
        });
        ctx.fillStyle = mutedColor;
        ctx.fillText("0", padL - 5, botPadAux);
      }
      ctx.restore();
    }

    // User annotations markers on timeline
    ctx.font = 'bold 9px "JetBrains Mono", Consolas, monospace';
    for (const note of state.customNotes) {
      if (note.date >= metrics.fromDate && note.date <= metrics.toDate) {
        const nt = new Date(note.date + "T12:00:00").getTime();
        const nx = Math.round(xOf(nt)) + 0.5;
        ctx.strokeStyle = amberColor;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(nx, padT);
        ctx.lineTo(nx, padT + plotH);
        ctx.stroke();
        ctx.fillStyle = amberColor;
        ctx.fillRect(nx - 8, padT + 2, 16, 12);
        ctx.fillStyle = "#0b0d10";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("N", nx, padT + 8);
      }
    }

    // Career milestone pins (1G..NG, ATH, MIN >1A) with anti-collision badge placement
    if (state.showChartMilestones && currentMilestones) {
      const rawPins = [];
      const goldsInWin = currentMilestones.gold_milestones.filter(
        (gm) => gm.date >= metrics.fromDate && gm.date <= metrics.toDate
      );
      // Coalesce multi-jump Golds sharing identical ISO timestamp (e.g., 2G-3G)
      const groupedGolds = [];
      for (const gm of goldsInWin) {
        const lastG = groupedGolds[groupedGolds.length - 1];
        if (lastG && lastG.iso === gm.iso) {
          lastG.endGold = gm.gold;
        } else {
          groupedGolds.push({
            iso: gm.iso,
            iron: gm.iron,
            startGold: gm.gold,
            endGold: gm.gold,
          });
        }
      }
      const stepFilter = groupedGolds.length > 12 ? Math.ceil(groupedGolds.length / 10) : 1;
      groupedGolds.forEach((gg, idx) => {
        if (stepFilter > 1 && idx !== 0 && idx !== groupedGolds.length - 1 && gg.endGold % stepFilter !== 0) {
          return;
        }
        const lbl = gg.startGold === gg.endGold ? `${gg.startGold}G` : `${gg.startGold}-${gg.endGold}G`;
        rawPins.push({
          tMs: new Date(gg.iso).getTime(),
          iso: gg.iso,
          date: gg.iso.slice(0, 10),
          iron: gg.iron,
          label: lbl,
          kind: "gold",
        });
      });

      const ath = currentMilestones.ath;
      if (ath && ath.date >= metrics.fromDate && ath.date <= metrics.toDate) {
        rawPins.push({
          tMs: new Date(ath.iso).getTime(),
          iso: ath.iso,
          date: ath.date,
          iron: ath.iron,
          label: "ATH",
          kind: "ath",
        });
      }

      const lowY1 = currentMilestones.low_after_year1;
      if (lowY1 && lowY1.eligible && lowY1.date >= metrics.fromDate && lowY1.date <= metrics.toDate) {
        rawPins.push({
          tMs: new Date(lowY1.iso).getTime(),
          iso: lowY1.iso,
          date: lowY1.date,
          iron: lowY1.iron,
          label: "MIN>1A",
          kind: "low",
        });
      }

      rawPins.sort((a, b) => a.tMs - b.tMs);
      const goldCol = cssVar("--coin-g") || amberColor;
      const panelBg = cssVar("--panel");

      ctx.font = 'bold 9px "JetBrains Mono", Consolas, monospace';
      for (const pin of rawPins) {
        const px = Math.round(xOf(pin.tMs)) + 0.5;
        const py = Math.round(yOf(pin.iron)) + 0.5;
        if (px < padL || px > padL + plotW) continue;

        const col = pin.kind === "ath" ? upColor : pin.kind === "low" ? downColor : goldCol;
        const textW = ctx.measureText(pin.label).width;
        const bw = Math.ceil(textW + 8);
        const bh = 13;

        const offsets = pin.kind === "low" ? [10, 25, -21, 40, -36] : [-21, -36, 10, -51, 25];
        let bx = Math.max(padL + 1, Math.min(padL + plotW - bw - 1, Math.round(px - bw / 2)));
        let by = Math.max(padT + 2, Math.min(padT + plotH - bh - 2, Math.round(py + offsets[0])));

        for (const off of offsets) {
          const candY = Math.max(padT + 2, Math.min(padT + plotH - bh - 2, Math.round(py + off)));
          const overlaps = placedBoxes.some(
            (b) => !(bx + bw + 3 < b.x1 || bx - 3 > b.x2 || candY + bh + 2 < b.y1 || candY - 2 > b.y2)
          );
          if (!overlaps) {
            by = candY;
            break;
          }
        }
        placedBoxes.push({ x1: bx, x2: bx + bw, y1: by, y2: by + bh });

        // Connector stem
        const stemTargetY = by < py ? by + bh : by;
        ctx.save();
        ctx.strokeStyle = col;
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 2]);
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px, stemTargetY);
        ctx.stroke();
        ctx.restore();

        // Point dot on curve
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(px, py, 3, 0, Math.PI * 2);
        ctx.fill();

        // Tag pill
        ctx.fillStyle = panelBg;
        ctx.fillRect(bx, by, bw, bh);
        ctx.strokeStyle = col;
        ctx.lineWidth = 1;
        ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
        ctx.fillStyle = col;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(pin.label, bx + bw / 2, by + bh / 2 + 0.5);

        chartHitTargets.unshift({
          kind: "silver_pin",
          auxKey: null,
          cx: px,
          cy: py,
          x1: bx,
          y1: by,
          x2: bx + bw,
          y2: by + bh,
          tMs: pin.tMs,
          date: pin.date,
          iso: pin.iso,
          val: pin.iron,
          label: pin.label,
        });
      }
    }

    // Highlight hovered clickable badge or vertex on the chart
    if (hoveredHitTarget) {
      ctx.save();
      ctx.strokeStyle = amberColor;
      ctx.lineWidth = 1.8;
      ctx.strokeRect(
        hoveredHitTarget.x1 - 1.5,
        hoveredHitTarget.y1 - 1.5,
        hoveredHitTarget.x2 - hoveredHitTarget.x1 + 3,
        hoveredHitTarget.y2 - hoveredHitTarget.y1 + 3
      );
      ctx.beginPath();
      ctx.arc(hoveredHitTarget.cx, hoveredHitTarget.cy, 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Drag zoom selection overlay
    if (dragZoomStart !== null && dragZoomCurrent !== null) {
      const x1 = Math.max(padL, Math.min(padL + plotW, dragZoomStart));
      const x2 = Math.max(padL, Math.min(padL + plotW, dragZoomCurrent));
      ctx.fillStyle = cssVar("--amber-bg");
      ctx.fillRect(Math.min(x1, x2), padT, Math.abs(x2 - x1), plotH);
      ctx.strokeStyle = amberColor;
      ctx.strokeRect(Math.min(x1, x2), padT, Math.abs(x2 - x1), plotH);
    }

    // Active crosshair
    if (equityHoverIdx !== null && pts[equityHoverIdx]) {
      const hp = pts[equityHoverIdx];
      const cx = Math.round(xOf(hp.tMs)) + 0.5;
      const cy = Math.round(yOf(hp.iron)) + 0.5;

      ctx.save();
      ctx.strokeStyle = cssVar("--crosshair");
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 2]);
      ctx.beginPath();
      ctx.moveTo(cx, padT);
      ctx.lineTo(cx, padT + plotH);
      ctx.moveTo(padL, cy);
      ctx.lineTo(padL + plotW, cy);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = amberColor;
      ctx.beginPath();
      ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
      ctx.fill();

      // Also draw active crosshair dots + floating direct value tags on each active Aux line!
      if (activeAux.length > 0) {
        const refIso = hp.rec.iso || `${hp.rec.date}T23:59:59`;
        const snapAtHover = findAuxAtIso(refIso);
        if (snapAtHover) {
          const panelBg = cssVar("--panel");
          let lastTagY = -999;
          ctx.font = 'bold 9.5px "JetBrains Mono", Consolas, monospace';
          for (const key of activeAux) {
            const sc = auxScales[key];
            if (!sc) continue;
            const val = snapAtHover[key] || 0;
            const ay = Math.round(sc.yAux(val)) + 0.5;

            ctx.fillStyle = panelBg;
            ctx.beginPath();
            ctx.arc(cx, ay, 5, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = sc.color;
            ctx.beginPath();
            ctx.arc(cx, ay, 3.5, 0, Math.PI * 2);
            ctx.fill();

            const tagTxt = `${sc.tag} ${val.toLocaleString("pt-BR")}`;
            const tw = Math.ceil(ctx.measureText(tagTxt).width + 8);
            const th = 14;
            const tx = cx + 8 + tw <= padL + plotW ? cx + 8 : cx - 8 - tw;
            let ty = Math.max(padT + 2, Math.min(padT + plotH - th - 2, Math.round(ay - th / 2)));
            if (Math.abs(ty - lastTagY) < th + 2) {
              ty = Math.min(padT + plotH - th - 2, lastTagY + th + 2);
            }
            lastTagY = ty;

            ctx.fillStyle = panelBg;
            ctx.fillRect(tx, ty, tw, th);
            ctx.strokeStyle = sc.color;
            ctx.lineWidth = 1.2;
            ctx.strokeRect(tx + 0.5, ty + 0.5, tw - 1, th - 1);
            ctx.fillStyle = sc.color;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(tagTxt, tx + tw / 2, ty + th / 2 + 0.5);
          }
        }
      }
    } else {
      updateEquityHud(pts[pts.length - 1].rec);
    }
  }

  // Minimap brush chart
  function drawMinimap() {
    const canvas = document.getElementById("minimapCanvas");
    const { ctx, w, h } = setupHiDPICanvas(canvas);
    ctx.clearRect(0, 0, w, h);

    const bounds = yearBounds(state.year);
    const sub = state.year === "all" ? ALL_RECORDS : ALL_RECORDS.filter((r) => r.year === Number(state.year));
    if (!sub.length) return;

    const minT = new Date(bounds.min + "T00:00:00").getTime();
    const maxT = Math.max(minT + 86400000, new Date(bounds.max + "T23:59:59").getTime());

    let minI = Infinity;
    let maxI = -Infinity;
    for (const r of sub) {
      if (r.iron < minI) minI = r.iron;
      if (r.iron > maxI) maxI = r.iron;
    }
    if (minI === maxI) {
      minI -= 10000;
      maxI += 10000;
    }

    const xOf = (t) => ((t - minT) / (maxT - minT)) * w;
    const yOf = (iron) => h - 4 - ((iron - minI) / (maxI - minI)) * (h - 8);

    ctx.strokeStyle = cssVar("--muted");
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < sub.length; i++) {
      const x = xOf(new Date(sub[i].iso).getTime());
      const y = yOf(sub[i].iron);
      if (i === 0) ctx.moveTo(x, y);
      else {
        ctx.lineTo(x, yOf(sub[i - 1].iron));
        ctx.lineTo(x, y);
      }
    }
    ctx.stroke();

    // Highlight current [state.from, state.to] window
    const selX1 = Math.max(0, Math.min(w, xOf(new Date(state.from + "T00:00:00").getTime())));
    const selX2 = Math.max(0, Math.min(w, xOf(new Date(state.to + "T23:59:59").getTime())));
    ctx.fillStyle = cssVar("--amber-bg");
    ctx.fillRect(selX1, 0, Math.max(4, selX2 - selX1), h);
    ctx.strokeStyle = cssVar("--amber");
    ctx.lineWidth = 1.5;
    ctx.strokeRect(selX1, 0.5, Math.max(4, selX2 - selX1), h - 1);

    document.getElementById("minimapRangeLabel").textContent =
      `${fmtDateBR(state.from)} → ${fmtDateBR(state.to)} (${daysInclusive(state.from, state.to)}d)`;

    canvas._minimapMeta = { minT, maxT, w };
  }

  // =========================================================================
  // 2. RIGHT-HAND KEY/VALUE FINANCIAL SUMMARY TABLE
  // =========================================================================
  function renderSummaryTable(metrics) {
    // Compare against preceding window of identical length
    const prevTo = shiftDate(metrics.fromDate, -1);
    const prevFrom = shiftDate(prevTo, -(metrics.days - 1));
    const prevMetrics = computePeriodMetrics(prevFrom, prevTo);
    const diffVsPrev = metrics.netIron - prevMetrics.netIron;

    const proj30d = metrics.closingIron + metrics.avgDaily * 30;
    const profitFactor = metrics.grossOut > 0 ? (metrics.grossIn / metrics.grossOut).toFixed(2) : "∞";

    document.getElementById("summarySpanTag").textContent = `${metrics.days}D · ${metrics.inRange.length} OPS`;

    const netCls = metrics.netIron > 0 ? "pos" : metrics.netIron < 0 ? "neg" : "";
    const vsCls = diffVsPrev > 0 ? "pos" : diffVsPrev < 0 ? "neg" : "";
    const pctStr = (metrics.pct >= 0 ? "+" : "") + metrics.pct.toFixed(2) + "%";

    const rows = [
      ["Saldo de Abertura", fmtWurmHTML(metrics.openingIron), metrics.prevBefore ? `em ${fmtDateBR(metrics.prevBefore.date)}` : "1º reg."],
      ["Saldo de Fechamento", fmtWurmHTML(metrics.closingIron), `em ${fmtDateBR(metrics.closingRec.date)}`],
      ["Variação Líquida (Δ)", `<span class="${netCls}">${fmtWurmHTML(metrics.netIron, true)}</span>`, `<span class="${netCls}">(${pctStr})</span>`],
      ["Vs. Janela Anterior", `<span class="${vsCls}">${fmtWurmHTML(diffVsPrev, true)}</span>`, `${metrics.days}d ant.`],
      ["Entradas Brutas (+)", `<span class="pos">${fmtWurmHTML(metrics.grossIn, true)}</span>`, `${metrics.countIn} ops`],
      ["Saídas Brutas (-)", `<span class="neg">${fmtWurmHTML(-metrics.grossOut, true)}</span>`, `${metrics.countOut} ops`],
      ["Fator Lucro (In/Out)", `${profitFactor}x`, `Média ${fmtWurmPlain(metrics.avgDaily, true)}/d`],
      ["Pico no Período", `<span class="pos">${fmtWurmHTML(metrics.peakRec.iron)}</span>`, fmtDateBR(metrics.peakRec.date)],
      ["Vale no Período", `<span class="neg">${fmtWurmHTML(metrics.lowRec.iron)}</span>`, fmtDateBR(metrics.lowRec.date)],
      ["Max Drawdown (Pico→Fundo)", `<span class="neg">-${fmtWurmPlain(metrics.maxDdIron)}</span>`, `(-${metrics.maxDdPct.toFixed(1)}%)`],
      ["Projeção Linear (+30d)", fmtWurmHTML(Math.max(0, proj30d)), "EST."],
      ["Volume Explicado s/ Log", `${metrics.explainedPct.toFixed(1)}%`, metrics.blindGapsCount ? `${metrics.blindGapsCount} gaps >24h` : "0 gaps >24h"],
    ];

    const tbody = document.querySelector("#summaryTable tbody");
    tbody.innerHTML = rows
      .map(
        ([k, v, sub]) =>
          `<tr><td class="kv-key">${esc(k)}</td><td class="kv-val">${v}<span class="kv-sub">${sub}</span></td></tr>`
      )
      .join("");
  }

  // =========================================================================
  // 2B. CAREER MILESTONES, GOLD LADDER & ANNUAL TURNOVER PANEL
  // =========================================================================
  function renderMilestonesPanel() {
    const bodyEl = document.getElementById("milestonesBody");
    const btnToggle = document.getElementById("btnToggleMilestones");
    const btnPins = document.getElementById("btnToggleChartPins");
    if (bodyEl && btnToggle) {
      bodyEl.hidden = !state.milestonesExpanded;
      btnToggle.textContent = state.milestonesExpanded ? "RECOLHER ▲" : "EXPANDIR ▼";
    }
    if (btnPins) {
      btnPins.classList.toggle("active", state.showChartMilestones);
    }

    const recBox = document.getElementById("careerRecordsBox");
    const goldBox = document.getElementById("goldLadderBox");
    const annBox = document.getElementById("annualTurnoverBox");
    if (!recBox || !goldBox || !annBox) return;

    if (!currentMilestones || !ALL_RECORDS.length) {
      document.getElementById("msScopeBadge").textContent = "ESCOPO: SEM DADOS";
      document.getElementById("msCareerSpan").textContent = "—";
      document.getElementById("msGoldCount").textContent = "—";
      document.getElementById("msTotalTurnover").textContent = "—";
      recBox.innerHTML = `<div class="muted">Carregue uma pasta do Wurm para calcular os recordes.</div>`;
      goldBox.innerHTML = `<div class="muted">Sem registros.</div>`;
      annBox.innerHTML = `<div class="muted">Sem registros.</div>`;
      return;
    }

    const ms = currentMilestones;
    const totals = ms.career_totals;
    const golds = ms.gold_milestones;
    const ath = ms.ath;
    const lowY1 = ms.low_after_year1;
    const maxIn = ms.max_inflow;
    const maxMov = ms.max_movement;

    document.getElementById("msScopeBadge").textContent = `HISTÓRICO COMPLETO · ${(activePlayer || "CHAR").toUpperCase()}`;
    document.getElementById("msCareerSpan").textContent = `${fmtDateBR(totals.first_date)} → ${fmtDateBR(totals.last_date)} (${totals.career_days}d)`;
    document.getElementById("msGoldCount").textContent = golds.length ? `${golds.length} MARCOS CONQUISTADOS` : "0 GOLD CONQUISTADO";
    document.getElementById("msTotalTurnover").textContent = `GIRO ACUMULADO: ${fmtWurmPlain(totals.turnover_iron)}`;

    // 1. 2x2 Career Record KPI Cards
    const athBadge = ath.is_at_ath
      ? `<span class="kpi-badge pos">NO TOPO</span>`
      : `<span class="kpi-badge neg">-${ath.dd_from_ath_pct.toFixed(1)}% ATUAL</span>`;
    const athCard = `
      <div class="kpi-card" data-ms-date="${ath.date}" data-ms-iso="${ath.iso}" title="Máxima Histórica em ${esc(fmtDateTimeBR(ath.ts))} (${esc(ath.category_label)}: ${esc(fmtDateTimeBR(ath.context))}) — Clique para focar">
        <div class="kpi-top"><span class="kpi-label">Máxima Histórica (ATH)</span>${athBadge}</div>
        <div class="kpi-val pos">${fmtWurmHTML(ath.iron)}</div>
        <div class="kpi-meta">${esc(fmtDateTimeBR(ath.ts))} · ${esc(ath.category_label)}</div>
      </div>`;

    let lowCard = "";
    if (lowY1.eligible) {
      lowCard = `
        <div class="kpi-card" data-ms-date="${lowY1.date}" data-ms-iso="${lowY1.iso}" title="Menor saldo após completar 1 ano de jogo (≥ ${fmtDateBR(lowY1.cutoff_date)}): ${esc(fmtDateTimeBR(lowY1.ts))} (${esc(lowY1.category_label)}) — Clique para focar">
          <div class="kpi-top"><span class="kpi-label">Baixa Pós-1º Ano</span><span class="kpi-badge">≥ ${fmtDateBR(lowY1.cutoff_date)}</span></div>
          <div class="kpi-val neg">${fmtWurmHTML(lowY1.iron)}</div>
          <div class="kpi-meta">${esc(fmtDateTimeBR(lowY1.ts))} · ${esc(lowY1.category_label)}</div>
        </div>`;
    } else {
      lowCard = `
        <div class="kpi-card kpi-disabled" title="O personagem ainda não completou 1 ano corrido desde o primeiro log (${fmtDateBR(totals.first_date)})">
          <div class="kpi-top"><span class="kpi-label">Baixa Pós-1º Ano</span><span class="kpi-badge">&lt; 1 ANO</span></div>
          <div class="kpi-val muted">AGUARDANDO 1º ANO</div>
          <div class="kpi-meta">Elegível em ${fmtDateBR(lowY1.cutoff_date)} (faltam ${lowY1.days_until_eligible}d)</div>
        </div>`;
    }

    let inCard = "";
    if (maxIn.single) {
      const sIn = maxIn.single;
      const dIn = maxIn.direct;
      const bDay = maxIn.best_day;
      const inBadge = sIn.line_type === "balances"
        ? `<span class="kpi-badge amber">/BALANCES</span>`
        : `<span class="kpi-badge pos">DIRETA</span>`;
      let inMeta = `${esc(fmtDateTimeBR(sIn.ts))} · ${esc(sIn.category_label)}`;
      if (sIn.line_type === "balances" && dIn && dIn.iso !== sIn.iso) {
        inMeta = `${fmtDateBR(sIn.date)} · Direta: <span class="kpi-sublink" data-sub-date="${dIn.date}" data-sub-iso="${dIn.iso}" title="Maior entrada direta s/ janela /balances: ${esc(fmtDateTimeBR(dIn.ts))} (${esc(dIn.context)})">${esc(fmtWurmPlain(dIn.delta_iron, true))}</span>`;
      } else if (bDay && bDay.in_iron > sIn.delta_iron) {
        inMeta = `${fmtDateBR(sIn.date)} · Dia récord: <span class="kpi-sublink" data-sub-day="${bDay.date}" title="Dia de maior soma de entradas (${fmtDateBR(bDay.date)}: ${bDay.ops} entradas)">${esc(bDay.in_fmt)}</span>`;
      }
      inCard = `
        <div class="kpi-card" data-ms-date="${sIn.date}" data-ms-iso="${sIn.iso}" title="Maior Entrada em ${esc(fmtDateTimeBR(sIn.ts))}: ${esc(fmtDateTimeBR(sIn.context))} — Clique para focar">
          <div class="kpi-top"><span class="kpi-label">Maior Entrada (+Δ)</span>${inBadge}</div>
          <div class="kpi-val pos">${fmtWurmHTML(sIn.delta_iron, true)}</div>
          <div class="kpi-meta">${inMeta}</div>
        </div>`;
    } else {
      inCard = `
        <div class="kpi-card kpi-disabled">
          <div class="kpi-top"><span class="kpi-label">Maior Entrada (+Δ)</span></div>
          <div class="kpi-val muted">—</div>
          <div class="kpi-meta">Nenhuma entrada registrada</div>
        </div>`;
    }

    let movCard = "";
    if (maxMov.max_abs_op) {
      const mOp = maxMov.max_abs_op;
      const dOp = maxMov.max_direct_abs_op;
      const pDay = maxMov.peak_turnover_day;
      const movCls = mOp.delta_iron >= 0 ? "pos" : "neg";
      const movBadge = mOp.line_type === "balances"
        ? `<span class="kpi-badge amber">JANELA /BAL</span>`
        : `<span class="kpi-badge">OP ÚNICA</span>`;
      const directNote = mOp.line_type === "balances" && dOp && dOp.iso !== mOp.iso
        ? ` | Maior op direta: ${fmtWurmPlain(dOp.delta_iron, true)} em ${fmtDateBR(dOp.date)}`
        : "";
      const movMeta = pDay
        ? `${fmtDateBR(mOp.date)} · Giro 24h: <span class="kpi-sublink" data-sub-day="${pDay.date}" title="Dia de maior movimentação somada (Entradas + Saídas) em ${fmtDateBR(pDay.date)} (${pDay.ops} ops) — Clique para filtrar o dia">${esc(pDay.turnover_fmt)}</span>`
        : `${esc(fmtDateTimeBR(mOp.ts))} · ${esc(mOp.category_label)}`;
      movCard = `
        <div class="kpi-card" data-ms-date="${mOp.date}" data-ms-iso="${mOp.iso}" title="Maior Movimentação Única (|Δ|) em ${esc(fmtDateTimeBR(mOp.ts))}: ${esc(fmtDateTimeBR(mOp.context))}${esc(directNote)} — Clique para focar">
          <div class="kpi-top"><span class="kpi-label">Movimentação Máxima</span>${movBadge}</div>
          <div class="kpi-val ${movCls}">${fmtWurmHTML(mOp.delta_iron, true)}</div>
          <div class="kpi-meta">${movMeta}</div>
        </div>`;
    } else {
      movCard = `
        <div class="kpi-card kpi-disabled">
          <div class="kpi-top"><span class="kpi-label">Movimentação Máxima</span></div>
          <div class="kpi-val muted">—</div>
          <div class="kpi-meta">Sem variações</div>
        </div>`;
    }

    recBox.innerHTML = athCard + lowCard + inCard + movCard;

    recBox.querySelectorAll(".kpi-sublink").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        if (el.dataset.subDay) {
          focusMilestone(el.dataset.subDay, null, 0);
        } else if (el.dataset.subDate) {
          focusMilestone(el.dataset.subDate, el.dataset.subIso || null, 3);
        }
      });
    });
    recBox.querySelectorAll(".kpi-card:not(.kpi-disabled)").forEach((card) => {
      card.addEventListener("click", () => {
        focusMilestone(card.dataset.msDate, card.dataset.msIso || null, 3);
      });
    });

    // 2. Gold Progression Ladder (1º Gold, 2º Gold, 3º Gold...)
    if (!golds.length) {
      goldBox.innerHTML = `<div class="muted">Ainda não atingiu 1 Gold no banco (máxima atual: ${fmtWurmPlain(ath.iron)}).</div>`;
    } else {
      goldBox.innerHTML = `
        <table class="dense-table">
          <thead>
            <tr>
              <th style="width:62px">MARCO</th>
              <th class="num">SALDO BATIDO</th>
              <th style="width:92px">DATA</th>
              <th class="num" style="width:88px">TEMPO (Δ)</th>
            </tr>
          </thead>
          <tbody>
            ${golds
              .map((gm) => {
                const pace =
                  gm.gold === 1
                    ? `${gm.days_from_start}d (1º)`
                    : gm.days_from_prev === 0
                    ? `mesmo dia`
                    : `+${gm.days_from_prev}d`;
                const jumpHint = gm.multi_jump ? " (salto múltiplo)" : "";
                return `<tr class="ms-click-row" data-ms-date="${gm.date}" data-ms-iso="${gm.iso}" title="${gm.gold}º Gold atingido em ${esc(fmtDateTimeBR(gm.ts))} (${gm.days_from_start} dias desde o início)${jumpHint} · ${esc(gm.category_label)}: ${esc(fmtDateTimeBR(gm.context))}">
                  <td><span class="gold-badge">${gm.gold}º G</span></td>
                  <td class="num">${fmtWurmHTML(gm.iron)}</td>
                  <td class="mono">${fmtDateBR(gm.date)}</td>
                  <td class="num amber">${esc(pace)}</td>
                </tr>`;
              })
              .join("")}
          </tbody>
        </table>`;

      goldBox.querySelectorAll(".ms-click-row").forEach((tr) => {
        tr.addEventListener("click", () => {
          focusMilestone(tr.dataset.msDate, tr.dataset.msIso || null, 3);
        });
      });
    }

    // 3. Annual Movement / Turnover Summary Table
    annBox.innerHTML = `
      <table class="dense-table">
        <thead>
          <tr>
            <th style="width:48px">ANO</th>
            <th class="num" style="width:46px">OPS</th>
            <th class="num">ENTRADAS (+)</th>
            <th class="num">SAÍDAS (-)</th>
            <th class="num">GIRO (IN+OUT)</th>
            <th class="num">LÍQ. (Δ)</th>
            <th class="num">PICO</th>
          </tr>
        </thead>
        <tbody>
          ${ms.annual_summary
            .map((a) => {
              const netCls = a.net_iron > 0 ? "pos" : a.net_iron < 0 ? "neg" : "";
              return `<tr class="ms-click-row" data-yr="${a.year}" title="Ano ${a.year}: Abertura ${fmtWurmPlain(a.opening_iron)} → Fechamento ${fmtWurmPlain(a.closing_iron)} | Pico em ${fmtDateBR(a.peak_date)} — Clique para filtrar ${a.year}">
                <td class="mono"><strong>${a.year}</strong></td>
                <td class="num">${a.ops}</td>
                <td class="num pos">${fmtWurmPlain(a.gross_in, true)}</td>
                <td class="num neg">${fmtWurmPlain(-a.gross_out, true)}</td>
                <td class="num amber">${fmtWurmPlain(a.turnover_iron)}</td>
                <td class="num ${netCls}">${fmtWurmPlain(a.net_iron, true)}</td>
                <td class="num">${fmtWurmPlain(a.peak_iron)}</td>
              </tr>`;
            })
            .join("")}
          <tr class="annual-total-row ms-click-row" data-yr="all" title="Carreira completa (${fmtDateBR(totals.first_date)} → ${fmtDateBR(totals.last_date)}) — Clique para ver período ALL">
            <td class="mono">TOTAL</td>
            <td class="num">${totals.ops}</td>
            <td class="num pos">${fmtWurmPlain(totals.gross_in, true)}</td>
            <td class="num neg">${fmtWurmPlain(-totals.gross_out, true)}</td>
            <td class="num amber">${fmtWurmPlain(totals.turnover_iron)}</td>
            <td class="num ${totals.net_iron >= 0 ? "pos" : "neg"}">${fmtWurmPlain(totals.net_iron, true)}</td>
            <td class="num">${fmtWurmPlain(totals.peak_iron)}</td>
          </tr>
        </tbody>
      </table>`;

    annBox.querySelectorAll(".ms-click-row").forEach((tr) => {
      tr.addEventListener("click", () => {
        const y = tr.dataset.yr;
        state.year = y === "all" ? "all" : Number(y);
        state.highlightIso = null;
        syncYearStripUI();
        applyPreset("ALL");
      });
    });
  }

  // =========================================================================
  // 3. CASHFLOW BAR CHART (DAILY OR MONTHLY INFLOW vs OUTFLOW)
  // =========================================================================
  let flowBuckets = [];
  let flowHoverIdx = null;

  function drawFlowChart(metrics) {
    const canvas = document.getElementById("flowCanvas");
    const { ctx, w, h } = setupHiDPICanvas(canvas);
    ctx.clearRect(0, 0, w, h);

    const mode = state.flowMode === "auto" ? (metrics.days <= 62 ? "daily" : "monthly") : state.flowMode;
    document.getElementById("flowPanelTitle").textContent =
      mode === "daily" ? "FLUXO DIÁRIO (ENTRADAS × SAÍDAS)" : "FLUXO MENSAL (ENTRADAS × SAÍDAS)";

    const map = new Map();
    for (const r of metrics.inRange) {
      if (r.delta_iron === 0) continue;
      const key = mode === "daily" ? r.date : r.date.slice(0, 7);
      if (!map.has(key)) map.set(key, { key, inIron: 0, outIron: 0 });
      const b = map.get(key);
      if (r.delta_iron > 0) b.inIron += r.delta_iron;
      else b.outIron += Math.abs(r.delta_iron);
    }

    flowBuckets = Array.from(map.values()).sort((a, b) => a.key.localeCompare(b.key));
    if (!flowBuckets.length) return;

    const padL = 8;
    const padR = 54;
    const padT = 10;
    const padB = 20;
    const plotW = Math.max(10, w - padL - padR);
    const plotH = Math.max(10, h - padT - padB);

    let maxVal = 10000;
    for (const b of flowBuckets) {
      if (b.inIron > maxVal) maxVal = b.inIron;
      if (b.outIron > maxVal) maxVal = b.outIron;
    }
    maxVal *= 1.1;

    const midY = Math.round(padT + plotH / 2) + 0.5;
    const halfH = plotH / 2;

    // Gridlines
    ctx.strokeStyle = cssVar("--grid-line");
    ctx.lineWidth = 1;
    [padT + 0.5, midY, padT + plotH + 0.5].forEach((y) => {
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();
    });

    ctx.fillStyle = cssVar("--muted");
    ctx.font = '10px "JetBrains Mono", Consolas, monospace';
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("+" + fmtAxisUnit(ironToUnit(maxVal)), padL + plotW + 4, padT + 6);
    ctx.fillText("0", padL + plotW + 4, midY);
    ctx.fillText("-" + fmtAxisUnit(ironToUnit(maxVal)), padL + plotW + 4, padT + plotH - 6);

    const stepX = plotW / flowBuckets.length;
    const barW = Math.max(2, Math.min(22, stepX * 0.68));
    const upCol = cssVar("--up");
    const downCol = cssVar("--down");

    flowBuckets.forEach((b, idx) => {
      const cx = padL + idx * stepX + stepX / 2;
      const x = Math.round(cx - barW / 2);

      if (b.inIron > 0) {
        const bh = Math.max(1, (b.inIron / maxVal) * halfH);
        ctx.fillStyle = upCol;
        ctx.fillRect(x, Math.round(midY - bh), barW, bh);
      }
      if (b.outIron > 0) {
        const bh = Math.max(1, (b.outIron / maxVal) * halfH);
        ctx.fillStyle = downCol;
        ctx.fillRect(x, midY, barW, bh);
      }

      if (flowHoverIdx === idx) {
        ctx.strokeStyle = cssVar("--amber");
        ctx.strokeRect(x - 1, padT, barW + 2, plotH);
      }
    });

    // X labels
    ctx.fillStyle = cssVar("--muted");
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    const labelEvery = Math.max(1, Math.ceil(flowBuckets.length / 6));
    flowBuckets.forEach((b, idx) => {
      if (idx % labelEvery === 0 || idx === flowBuckets.length - 1) {
        const cx = padL + idx * stepX + stepX / 2;
        const lbl = mode === "daily" ? `${b.key.slice(8, 10)}/${b.key.slice(5, 7)}` : fmtYearMonthBR(b.key);
        ctx.fillText(lbl, cx, padT + plotH + 4);
      }
    });

    const activeB = flowBuckets[flowHoverIdx !== null ? flowHoverIdx : flowBuckets.length - 1];
    if (activeB) {
      const net = activeB.inIron - activeB.outIron;
      document.getElementById("flowHudLabel").textContent = fmtYearMonthBR(activeB.key);
      document.getElementById("flowHudIn").textContent = fmtWurmPlain(activeB.inIron, true);
      document.getElementById("flowHudOut").textContent = fmtWurmPlain(-activeB.outIron, true);
      const netEl = document.getElementById("flowHudNet");
      netEl.textContent = fmtWurmPlain(net, true);
      netEl.className = "hud-v " + (net >= 0 ? "pos" : "neg");
    }

    canvas._flowGeo = { padL, plotW, stepX, count: flowBuckets.length };
  }

  // =========================================================================
  // 4. SECONDARY PANEL B: CATEGORIES / COD CLIENTS / UPKEEP DEEDS / NOTES
  // =========================================================================
  function renderBreakdownPanel(metrics) {
    const container = document.getElementById("breakdownBody");
    const tab = state.breakdownTab;

    if (tab === "cat") {
      const byCat = new Map();
      let maxAbs = 1;
      for (const r of metrics.inRange) {
        if (r.delta_iron === 0) continue;
        if (!byCat.has(r.category)) {
          byCat.set(r.category, { label: r.category_label, count: 0, inIron: 0, outIron: 0, netIron: 0 });
        }
        const c = byCat.get(r.category);
        c.count++;
        if (r.delta_iron > 0) c.inIron += r.delta_iron;
        else c.outIron += Math.abs(r.delta_iron);
        c.netIron += r.delta_iron;
        if (Math.abs(c.netIron) > maxAbs) maxAbs = Math.abs(c.netIron);
      }
      const list = Array.from(byCat.values()).sort((a, b) => Math.abs(b.netIron) - Math.abs(a.netIron));
      if (!list.length) {
        container.innerHTML = `<div class="muted">Sem movimentações no período.</div>`;
        return;
      }
      container.innerHTML = `
        <table class="dense-table">
          <thead><tr><th>CATEGORIA</th><th class="num">OPS</th><th class="num">ENTRADAS</th><th class="num">SAÍDAS</th><th class="num">SALDO LÍQ.</th></tr></thead>
          <tbody>
            ${list
              .map((c) => {
                const pct = Math.min(100, Math.round((Math.abs(c.netIron) / maxAbs) * 100));
                const cls = c.netIron >= 0 ? "pos" : "neg";
                const barCls = c.netIron >= 0 ? "bar-fill-up" : "bar-fill-down";
                return `<tr>
                  <td title="${esc(c.label)}">
                    <div>${esc(c.label)}</div>
                    <div class="bar-meter"><div class="${barCls}" style="width:${pct}%"></div></div>
                  </td>
                  <td class="num">${c.count}</td>
                  <td class="num pos">${c.inIron ? fmtWurmPlain(c.inIron, true) : "—"}</td>
                  <td class="num neg">${c.outIron ? fmtWurmPlain(-c.outIron, true) : "—"}</td>
                  <td class="num ${cls}">${fmtWurmPlain(c.netIron, true)}</td>
                </tr>`;
              })
              .join("")}
          </tbody>
        </table>`;
    } else if (tab === "cod") {
      const byPlayer = new Map();
      for (const r of metrics.inRange) {
        if (r.category === "ENTREGA_COD" && r.counterparty) {
          if (!byPlayer.has(r.counterparty)) byPlayer.set(r.counterparty, { player: r.counterparty, count: 0, iron: 0 });
          const p = byPlayer.get(r.counterparty);
          p.count++;
          if (r.delta_iron > 0) p.iron += r.delta_iron;
        }
      }
      const list = Array.from(byPlayer.values()).sort((a, b) => b.iron - a.iron);
      if (!list.length) {
        container.innerHTML = `<div class="muted">Nenhuma entrega Wagoner COD paga neste período.</div>`;
        return;
      }
      container.innerHTML = `
        <table class="dense-table">
          <thead><tr><th>COMPRADOR (COD)</th><th class="num">ENTREGAS</th><th class="num">TOTAL RECEBIDO</th></tr></thead>
          <tbody>
            ${list
              .map(
                (p) => `<tr>
                  <td>${esc(p.player)}</td>
                  <td class="num">${p.count}</td>
                  <td class="num pos">${fmtWurmHTML(p.iron, true)}</td>
                </tr>`
              )
              .join("")}
          </tbody>
        </table>`;
    } else if (tab === "upkeep") {
      const ups = ALL_UPKEEPS.filter((u) => u.date >= metrics.fromDate && u.date <= metrics.toDate);
      const byDeed = new Map();
      for (const u of ups) {
        if (!byDeed.has(u.deed)) byDeed.set(u.deed, { deed: u.deed, count: 0, coinsIron: 0, chipsIron: 0 });
        const d = byDeed.get(u.deed);
        d.count++;
        if (u.is_chips) d.chipsIron += u.iron;
        else d.coinsIron += u.iron;
      }
      const list = Array.from(byDeed.values()).sort((a, b) => b.coinsIron + b.chipsIron - (a.coinsIron + a.chipsIron));
      if (!list.length) {
        container.innerHTML = `<div class="muted">Nenhum pagamento direto de upkeep registrado neste período.</div>`;
        return;
      }
      container.innerHTML = `
        <table class="dense-table">
          <thead><tr><th>DEED / VILA</th><th class="num">PAGTOS</th><th class="num">MOEDAS</th><th class="num">CHIPS</th></tr></thead>
          <tbody>
            ${list
              .map(
                (d) => `<tr>
                  <td title="${esc(d.deed)}">${esc(d.deed)}</td>
                  <td class="num">${d.count}</td>
                  <td class="num neg">${d.coinsIron ? fmtWurmPlain(d.coinsIron) : "—"}</td>
                  <td class="num muted">${d.chipsIron ? fmtWurmPlain(d.chipsIron) : "—"}</td>
                </tr>`
              )
              .join("")}
          </tbody>
        </table>`;
    } else if (tab === "notes") {
      container.innerHTML = `
        <div class="note-form">
          <input type="date" id="noteDateInput" class="t-input" value="${state.to}" />
          <input type="text" id="noteTextInput" class="t-input" style="flex:1" placeholder="Adicionar marco no gráfico..." />
          <button type="button" id="btnAddNote" class="t-btn">+ MARCO</button>
        </div>
        <table class="dense-table">
          <thead><tr><th style="width:90px">DATA</th><th>ANOTAÇÃO</th><th style="width:40px"></th></tr></thead>
          <tbody>
            ${state.customNotes
              .map(
                (n, idx) => `<tr>
                  <td class="mono">${esc(fmtDateBR(n.date))}</td>
                  <td title="${esc(n.label)}">${esc(n.label)}</td>
                  <td class="num"><button type="button" class="t-btn btn-del-note" data-idx="${idx}">×</button></td>
                </tr>`
              )
              .join("")}
          </tbody>
        </table>`;

      document.getElementById("btnAddNote").addEventListener("click", () => {
        const d = document.getElementById("noteDateInput").value;
        const t = document.getElementById("noteTextInput").value.trim();
        if (d && t) {
          state.customNotes.push({ date: d, label: t });
          state.customNotes.sort((a, b) => a.date.localeCompare(b.date));
          saveCustomNotes();
          refreshAll();
        }
      });
      container.querySelectorAll(".btn-del-note").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.customNotes.splice(Number(btn.dataset.idx), 1);
          saveCustomNotes();
          refreshAll();
        });
      });
    } else if (tab === "aux") {
      if (!ALL_AUX || !ALL_AUX.has_data) {
        container.innerHTML = `<div class="muted">Nenhuma leitura de Marks, Rift Points ou Jackal Points encontrada nos logs deste personagem.</div>`;
        return;
      }

      const snaps = ALL_AUX.snapshots || [];
      let prevS = null;
      const inWin = [];
      for (const s of snaps) {
        if (s.date < metrics.fromDate) prevS = s;
        else if (s.date <= metrics.toDate) inWin.push(s);
      }
      const openS = prevS || inWin[0] || snaps[0] || { marks: 0, rift: 0, jackal: 0 };
      const closeS = inWin.length ? inWin[inWin.length - 1] : openS;
      const dMarks = closeS.marks - openS.marks;
      const dRift = closeS.rift - openS.rift;
      const dJackal = closeS.jackal - openS.jackal;
      const peaks = ALL_AUX.peaks || { marks: 0, rift: 0, jackal: 0 };

      const fromYM = metrics.fromDate.slice(0, 7);
      const toYM = metrics.toDate.slice(0, 7);
      const monthsInWin = (ALL_AUX.monthly || [])
        .filter((m) => m.ym >= fromYM && m.ym <= toYM)
        .slice()
        .reverse();

      const evsInWin = (ALL_AUX.events || [])
        .filter((e) => e.date >= metrics.fromDate && e.date <= metrics.toDate)
        .slice()
        .reverse()
        .slice(0, 12);

      const fmtDeltaSpan = (d) => {
        if (!d) return `<span class="muted">0</span>`;
        return `<span class="${d > 0 ? "pos" : "neg"}">${fmtPtsSigned(d)}</span>`;
      };

      const findCareerPeakSnap = (k) => {
        let best = null;
        for (const s of snaps) {
          if (!best || (s[k] || 0) > (best[k] || 0)) best = s;
        }
        return best;
      };
      const pkM = findCareerPeakSnap("marks");
      const pkR = findCareerPeakSnap("rift");
      const pkJ = findCareerPeakSnap("jackal");
      const hlYM = state.auxHighlightDate ? state.auxHighlightDate.slice(0, 7) : "";

      container.innerHTML = `
        <div class="aux-summary-strip">
          <div class="aux-mini-card" data-aux-card="marks" title="Clique no cartão para ligar/desligar a linha de Marks no gráfico">
            <div class="aux-mini-k"><span>MARKS</span><span>${state.auxChart.marks ? "ON" : "OFF"}</span></div>
            <div class="aux-mini-v c-marks">${closeS.marks.toLocaleString("pt-BR")} <span class="muted" style="font-size:9.5px">(${fmtDeltaSpan(dMarks)})</span></div>
            <div class="aux-peak-line"><span>Pico:</span>${pkM && peaks.marks > 0 ? `<span class="aux-peak-jump" data-peak-key="marks" data-peak-date="${pkM.date}" data-peak-iso="${pkM.iso}" title="Ir para o pico histórico de Marks (${fmtDateBR(pkM.date)})">${peaks.marks.toLocaleString("pt-BR")} ↗</span>` : `<span>0</span>`}</div>
          </div>
          <div class="aux-mini-card" data-aux-card="rift" title="Clique no cartão para ligar/desligar a linha de Rift Points no gráfico">
            <div class="aux-mini-k"><span>RIFT PTS</span><span>${state.auxChart.rift ? "ON" : "OFF"}</span></div>
            <div class="aux-mini-v c-rift">${closeS.rift.toLocaleString("pt-BR")} <span class="muted" style="font-size:9.5px">(${fmtDeltaSpan(dRift)})</span></div>
            <div class="aux-peak-line"><span>Pico:</span>${pkR && peaks.rift > 0 ? `<span class="aux-peak-jump" data-peak-key="rift" data-peak-date="${pkR.date}" data-peak-iso="${pkR.iso}" title="Ir para o pico histórico de Rift Points (${fmtDateBR(pkR.date)})">${peaks.rift.toLocaleString("pt-BR")} ↗</span>` : `<span>0</span>`}</div>
          </div>
          <div class="aux-mini-card" data-aux-card="jackal" title="Clique no cartão para ligar/desligar a linha de Jackal Points no gráfico">
            <div class="aux-mini-k"><span>JACKAL</span><span>${state.auxChart.jackal ? "ON" : "OFF"}</span></div>
            <div class="aux-mini-v c-jackal">${closeS.jackal.toLocaleString("pt-BR")} <span class="muted" style="font-size:9.5px">(${fmtDeltaSpan(dJackal)})</span></div>
            <div class="aux-peak-line"><span>Pico:</span>${pkJ && peaks.jackal > 0 ? `<span class="aux-peak-jump" data-peak-key="jackal" data-peak-date="${pkJ.date}" data-peak-iso="${pkJ.iso}" title="Ir para o pico histórico de Jackal Points (${fmtDateBR(pkJ.date)})">${peaks.jackal.toLocaleString("pt-BR")} ↗</span>` : `<span>0</span>`}</div>
          </div>
        </div>
        <table class="dense-table">
          <thead>
            <tr>
              <th style="width:62px">MÊS</th>
              <th class="num">MARKS (Δ)</th>
              <th class="num">RIFT (Δ)</th>
              <th class="num">JACKAL (Δ)</th>
            </tr>
          </thead>
          <tbody>
            ${
              monthsInWin.length
                ? monthsInWin
                    .map(
                      (m) => `<tr class="ms-click-row${m.ym === hlYM ? " aux-row-highlight" : ""}" data-aux-ym="${m.ym}" title="Clique para filtrar ${fmtYearMonthBR(m.ym)} (${m.count} leituras /balances)">
                        <td class="mono">${fmtYearMonthBR(m.ym)}</td>
                        <td class="num"><span class="c-marks">${m.marks_close.toLocaleString("pt-BR")}</span> <span style="font-size:9.5px">(${fmtDeltaSpan(m.marks_delta)})</span></td>
                        <td class="num"><span class="c-rift">${m.rift_close.toLocaleString("pt-BR")}</span> <span style="font-size:9.5px">(${fmtDeltaSpan(m.rift_delta)})</span></td>
                        <td class="num"><span class="c-jackal">${m.jackal_close.toLocaleString("pt-BR")}</span> <span style="font-size:9.5px">(${fmtDeltaSpan(m.jackal_delta)})</span></td>
                      </tr>`
                    )
                    .join("")
                : `<tr><td colspan="4" class="muted">Sem leituras /balances nos meses desta janela.</td></tr>`
            }
          </tbody>
        </table>
        ${
          evsInWin.length
            ? `<div class="aux-section-lbl">EVENTOS AUXILIARES NA JANELA</div>
               <table class="dense-table">
                 <tbody>
                   ${evsInWin
                     .map((ev) => {
                       const cCls = ev.currency === "marks" ? "c-marks" : ev.currency === "rift" ? "c-rift" : "c-jackal";
                       const cTag = ev.currency === "marks" ? "MKS" : ev.currency === "rift" ? "RIFT" : "JKL";
                       const dTxt = ev.delta === null || ev.delta === undefined ? "+pts" : fmtPtsSigned(ev.delta);
                       const rowHl = state.auxHighlightDate === ev.date ? ` class="aux-row-highlight"` : "";
                       return `<tr${rowHl}>
                         <td class="mono" style="width:70px">${fmtDateBR(ev.date).slice(0, 5)}</td>
                         <td class="${cCls}" style="width:42px"><strong>${cTag}</strong></td>
                         <td class="num ${ev.delta < 0 ? "neg" : "pos"}" style="width:58px">${esc(dTxt)}</td>
                         <td class="muted" title="${esc(ev.detail)}">${esc(ev.detail)}</td>
                       </tr>`;
                     })
                     .join("")}
                 </tbody>
               </table>`
            : ""
        }`;

      container.querySelectorAll(".aux-peak-jump").forEach((el) => {
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          focusAuxPoint(el.dataset.peakKey, el.dataset.peakDate, el.dataset.peakIso || null);
        });
      });
      container.querySelectorAll("[data-aux-card]").forEach((card) => {
        card.addEventListener("click", () => toggleAuxSeries(card.dataset.auxCard));
      });
      container.querySelectorAll("[data-aux-ym]").forEach((tr) => {
        tr.addEventListener("click", () => {
          const [yr, mo] = tr.dataset.auxYm.split("-").map(Number);
          state.year = yr;
          syncYearStripUI();
          state.from = `${tr.dataset.auxYm}-01`;
          state.to = lastDayOfMonth(yr, mo);
          const bounds = yearBounds(yr);
          if (state.to > bounds.max) state.to = bounds.max;
          syncInputsAndRefresh();
        });
      });
    }
  }

  // =========================================================================
  // 5. SECONDARY PANEL C: DAILY HEATMAP & PERIOD COMPARISON (A vs B)
  // =========================================================================
  function renderRightPanel(metrics) {
    const container = document.getElementById("rightTabBody");
    const hint = document.getElementById("heatmapHint");

    if (state.rightTab === "heatmap") {
      hint.textContent = "Clique em um dia para inspecionar";
      const byDay = new Map();
      for (const r of metrics.inRange) {
        if (r.delta_iron === 0) continue;
        byDay.set(r.date, (byDay.get(r.date) || 0) + r.delta_iron);
      }
      const days = Array.from(byDay.entries()).sort((a, b) => b[0].localeCompare(a[0]));
      if (!days.length) {
        container.innerHTML = `<div class="muted">Nenhum dia com variação líquida no período.</div>`;
        return;
      }
      container.innerHTML = `<div class="heatmap-grid">
        ${days
          .map(([d, net]) => {
            const cls = net > 0 ? "pos" : "neg";
            const bg = net > 0 ? "var(--up-bg)" : "var(--down-bg)";
            return `<div class="hm-cell" data-date="${d}" style="background:${bg}" title="${fmtDateBR(d)}: ${fmtWurmPlain(net, true)}">
              <span class="hm-date">${d.slice(8, 10)}/${d.slice(5, 7)}</span>
              <span class="hm-val ${cls}">${fmtWurmPlain(net, true)}</span>
            </div>`;
          })
          .join("")}
      </div>`;

      container.querySelectorAll(".hm-cell").forEach((cell) => {
        cell.addEventListener("click", () => {
          state.from = cell.dataset.date;
          state.to = cell.dataset.date;
          syncInputsAndRefresh();
        });
      });
    } else {
      hint.textContent = "Comparação Lado a Lado";
      // Gather available YYYY-MM months across dataset
      const monthsSet = new Set(ALL_RECORDS.map((r) => r.date.slice(0, 7)));
      const monthsList = Array.from(monthsSet).sort();
      if (!monthsList.includes(state.compareMonthA)) state.compareMonthA = monthsList[Math.max(0, monthsList.length - 2)];
      if (!monthsList.includes(state.compareMonthB)) state.compareMonthB = monthsList[monthsList.length - 1];

      const rangeForYM = (ym) => {
        const [y, m] = ym.split("-").map(Number);
        return [`${ym}-01`, lastDayOfMonth(y, m)];
      };
      const [a1, a2] = rangeForYM(state.compareMonthA);
      const [b1, b2] = rangeForYM(state.compareMonthB);
      const mA = computePeriodMetrics(a1, a2);
      const mB = computePeriodMetrics(b1, b2);
      const diffNet = mB.netIron - mA.netIron;

      container.innerHTML = `
        <div class="note-form">
          <select id="cmpSelectA" class="t-select" style="flex:1">
            ${monthsList.map((m) => `<option value="${m}" ${m === state.compareMonthA ? "selected" : ""}>MÊS A: ${fmtYearMonthBR(m)}</option>`).join("")}
          </select>
          <select id="cmpSelectB" class="t-select" style="flex:1">
            ${monthsList.map((m) => `<option value="${m}" ${m === state.compareMonthB ? "selected" : ""}>MÊS B: ${fmtYearMonthBR(m)}</option>`).join("")}
          </select>
        </div>
        <table class="dense-table">
          <thead><tr><th>MÉTRICA</th><th class="num">${fmtYearMonthBR(state.compareMonthA)}</th><th class="num">${fmtYearMonthBR(state.compareMonthB)}</th><th class="num">DIFERENÇA (B-A)</th></tr></thead>
          <tbody>
            <tr>
              <td>Saldo Final</td>
              <td class="num">${fmtWurmPlain(mA.closingIron)}</td>
              <td class="num">${fmtWurmPlain(mB.closingIron)}</td>
              <td class="num ${mB.closingIron - mA.closingIron >= 0 ? "pos" : "neg"}">${fmtWurmPlain(mB.closingIron - mA.closingIron, true)}</td>
            </tr>
            <tr>
              <td>Variação Líquida</td>
              <td class="num ${mA.netIron >= 0 ? "pos" : "neg"}">${fmtWurmPlain(mA.netIron, true)}</td>
              <td class="num ${mB.netIron >= 0 ? "pos" : "neg"}">${fmtWurmPlain(mB.netIron, true)}</td>
              <td class="num ${diffNet >= 0 ? "pos" : "neg"}">${fmtWurmPlain(diffNet, true)}</td>
            </tr>
            <tr>
              <td>Entradas Brutas</td>
              <td class="num pos">${fmtWurmPlain(mA.grossIn, true)}</td>
              <td class="num pos">${fmtWurmPlain(mB.grossIn, true)}</td>
              <td class="num">${fmtWurmPlain(mB.grossIn - mA.grossIn, true)}</td>
            </tr>
            <tr>
              <td>Saídas Brutas</td>
              <td class="num neg">${fmtWurmPlain(-mA.grossOut, true)}</td>
              <td class="num neg">${fmtWurmPlain(-mB.grossOut, true)}</td>
              <td class="num">${fmtWurmPlain(mB.grossOut - mA.grossOut, true)}</td>
            </tr>
            <tr>
              <td>Operações</td>
              <td class="num">${mA.inRange.length}</td>
              <td class="num">${mB.inRange.length}</td>
              <td class="num">${mB.inRange.length - mA.inRange.length}</td>
            </tr>
          </tbody>
        </table>`;

      document.getElementById("cmpSelectA").addEventListener("change", (e) => {
        state.compareMonthA = e.target.value;
        renderRightPanel(metrics);
      });
      document.getElementById("cmpSelectB").addEventListener("change", (e) => {
        state.compareMonthB = e.target.value;
        renderRightPanel(metrics);
      });
    }
  }

  // =========================================================================
  // 6. OPERATIONS BLOTTER TABLE
  // =========================================================================
  let currentBlotterRows = [];

  function renderBlotter(metrics) {
    const cat = document.getElementById("fltCategory").value;
    const dir = document.getElementById("fltDir").value;
    const exp = document.getElementById("fltExplained").value;
    const minVal = Number(document.getElementById("fltMin").value);
    const q = document.getElementById("fltSearch").value.trim().toLowerCase();

    const filtered = metrics.inRange.filter((r) => {
      if (cat !== "ALL" && r.category !== cat) return false;
      if (dir === "nonzero" && r.delta_iron === 0) return false;
      if (dir === "in" && r.delta_iron <= 0) return false;
      if (dir === "out" && r.delta_iron >= 0) return false;
      if (exp === "yes" && !r.explained) return false;
      if (exp === "no" && r.explained) return false;
      if (minVal > 0 && Math.abs(r.delta_iron) < minVal) return false;
      if (
        q &&
        !(
          r.context.toLowerCase().includes(q) ||
          r.category_label.toLowerCase().includes(q) ||
          (r.counterparty && r.counterparty.toLowerCase().includes(q)) ||
          r.ts.includes(q) ||
          fmtDateTimeBR(r.ts).includes(q)
        )
      ) {
        return false;
      }
      return true;
    });

    const sk = state.sortKey;
    const mul = state.sortAsc ? 1 : -1;
    filtered.sort((a, b) => {
      const va = a[sk];
      const vb = b[sk];
      if (typeof va === "number" && typeof vb === "number") return (va - vb) * mul;
      return String(va).localeCompare(String(vb)) * mul;
    });

    currentBlotterRows = filtered;
    document.getElementById("blotterCount").textContent = String(filtered.length);

    const tbody = document.getElementById("blotterBody");
    if (!filtered.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="muted" style="text-align:center;padding:16px">Nenhuma operação corresponde aos filtros ativos.</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered
      .map((r) => {
        const dCls = r.delta_iron > 0 ? "pos" : r.delta_iron < 0 ? "neg" : "muted";
        const statusBadge = r.explained
          ? `<span class="tag-status tag-exp">EXPLICADO</span>`
          : `<span class="tag-status tag-unexp">N/ EXPLIC.</span>`;
        const hlCls = state.highlightIso && r.iso === state.highlightIso ? ` class="blotter-highlight"` : "";
        return `<tr data-iso="${r.iso}"${hlCls}>
          <td class="col-ts">${esc(fmtDateTimeBR(r.ts))}</td>
          <td class="col-num ${dCls}">${r.delta_iron === 0 ? "0i" : fmtWurmHTML(r.delta_iron, true)}</td>
          <td class="col-num">${fmtWurmHTML(r.iron)}</td>
          <td class="col-gap">${esc(r.gap || "—")}</td>
          <td class="col-cat" title="${esc(r.category_label)}">${esc(r.category_label)}</td>
          <td class="col-status">${statusBadge}</td>
          <td class="col-ctx" title="${esc(fmtDateTimeBR(r.context))}">${esc(fmtDateTimeBR(r.context))}</td>
        </tr>`;
      })
      .join("");
  }

  // =========================================================================
  // 7. MASTER REFRESH & EVENT WIRING
  // =========================================================================
  let latestMetrics = null;

  function refreshAll() {
    if (state.from > state.to) {
      const tmp = state.from;
      state.from = state.to;
      state.to = tmp;
    }
    document.getElementById("inputFrom").value = state.from;
    document.getElementById("inputTo").value = state.to;
    writeHashState();

    const metrics = computePeriodMetrics(state.from, state.to);
    latestMetrics = metrics;

    // Topbar
    if (activePlayer) {
      document.title = `${activePlayer.toUpperCase()} // WURM FINANCIAL TERMINAL`;
    }
    document.getElementById("hdrBalance").innerHTML = fmtWurmHTML(metrics.closingIron);
    const hdrDelta = document.getElementById("hdrDelta");
    const pctStr = (metrics.pct >= 0 ? "+" : "") + metrics.pct.toFixed(2) + "%";
    hdrDelta.textContent = `${fmtWurmPlain(metrics.netIron, true)} (${pctStr})`;
    hdrDelta.className = "ticker-delta " + (metrics.netIron >= 0 ? "pos" : "neg");
    document.getElementById("hdrExplained").textContent = `${metrics.explainedPct.toFixed(1)}%`;
    document.getElementById("hdrCount").textContent = `${metrics.inRange.length}/${ALL_RECORDS.length}`;
    const verTag = DATA.version ? `v${DATA.version}` : "v3.4";
    document.getElementById("hdrUpdated").textContent = `${verTag} · ${fmtDateTimeBR(DATA.generated_at)}`;

    document.getElementById("periodMetaText").textContent =
      `JANELA: ${fmtDateBR(state.from)} → ${fmtDateBR(state.to)} (${metrics.days}D) · ABERTURA: ${fmtWurmPlain(metrics.openingIron)} · FECHAMENTO: ${fmtWurmPlain(metrics.closingIron)}`;

    renderAuxTopbarAndToggles();
    drawEquityChart(metrics);
    drawMinimap();
    renderSummaryTable(metrics);
    renderMilestonesPanel();
    drawFlowChart(metrics);
    renderBreakdownPanel(metrics);
    renderRightPanel(metrics);
    renderBlotter(metrics);
  }

  function syncInputsAndRefresh() {
    document.querySelectorAll("#presetStrip .t-btn, #monthStrip .t-btn").forEach((b) => b.classList.remove("active"));
    refreshAll();
  }

  function applyPreset(preset) {
    const bounds = yearBounds(state.year);
    const maxD = bounds.max;
    const minD = bounds.min;
    const yr = maxD.slice(0, 4);
    const mo = Number(maxD.slice(5, 7));

    if (preset === "1D") {
      state.from = maxD;
      state.to = maxD;
    } else if (preset === "7D") {
      state.from = shiftDate(maxD, -6);
      state.to = maxD;
    } else if (preset === "30D") {
      state.from = shiftDate(maxD, -29);
      state.to = maxD;
    } else if (preset === "MTD") {
      state.from = `${yr}-${String(mo).padStart(2, "0")}-01`;
      state.to = maxD;
    } else if (preset === "QTD") {
      const qStartMonth = Math.floor((mo - 1) / 3) * 3 + 1;
      state.from = `${yr}-${String(qStartMonth).padStart(2, "0")}-01`;
      state.to = maxD;
    } else if (preset === "YTD") {
      state.from = `${yr}-01-01`;
      state.to = maxD;
    } else {
      state.from = minD;
      state.to = maxD;
    }
    if (state.from < minD) state.from = minD;
    refreshAll();
  }

  // Interactive Canvas Events (Crosshair, Clickable Peaks/Pins & Drag-Zoom)
  function findChartHitTarget(mx, my) {
    // 1. Check pill bounding boxes first (peaks, current tags, milestone pins)
    for (const t of chartHitTargets) {
      if (t.kind !== "aux_vertex") {
        if (mx >= t.x1 - 2 && mx <= t.x2 + 2 && my >= t.y1 - 2 && my <= t.y2 + 2) {
          return t;
        }
      }
    }
    // 2. Check vertex/point dots within 9px radius
    let best = null;
    let bestDist = 9.5;
    for (const t of chartHitTargets) {
      const d = Math.hypot(mx - t.cx, my - t.cy);
      if (d < bestDist) {
        bestDist = d;
        best = t;
      }
    }
    return best;
  }

  function bindCanvasInteractions() {
    const eqCanvas = document.getElementById("equityCanvas");
    let dragStartY = null;

    eqCanvas.addEventListener("mousemove", (e) => {
      if (!equityGeometry) return;
      const rect = eqCanvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;

      if (dragZoomStart !== null) {
        dragZoomCurrent = mx;
      }

      const hit = dragZoomStart === null ? findChartHitTarget(mx, my) : null;
      hoveredHitTarget = hit;
      eqCanvas.style.cursor = hit ? "pointer" : "crosshair";

      const { pts, padL, plotW, minT, maxT } = equityGeometry;
      const clampedX = Math.max(padL, Math.min(padL + plotW, mx));
      const targetT = hit ? hit.tMs : minT + ((clampedX - padL) / plotW) * (maxT - minT);

      // Search closest step point
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < pts.length; i++) {
        const d = Math.abs(pts[i].tMs - targetT);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      equityHoverIdx = bestIdx;
      updateEquityHud(pts[bestIdx].rec);
      drawEquityChart(latestMetrics);
    });

    eqCanvas.addEventListener("mousedown", (e) => {
      const rect = eqCanvas.getBoundingClientRect();
      dragZoomStart = e.clientX - rect.left;
      dragZoomCurrent = dragZoomStart;
      dragStartY = e.clientY - rect.top;
    });

    window.addEventListener("mouseup", (e) => {
      if (dragZoomStart !== null && dragZoomCurrent !== null && equityGeometry) {
        const dist = Math.abs(dragZoomCurrent - dragZoomStart);
        if (dist > 14) {
          const { padL, plotW, minT, maxT } = equityGeometry;
          const x1 = Math.max(padL, Math.min(padL + plotW, Math.min(dragZoomStart, dragZoomCurrent)));
          const x2 = Math.max(padL, Math.min(padL + plotW, Math.max(dragZoomStart, dragZoomCurrent)));
          const t1 = minT + ((x1 - padL) / plotW) * (maxT - minT);
          const t2 = minT + ((x2 - padL) / plotW) * (maxT - minT);
          state.from = new Date(t1).toISOString().slice(0, 10);
          state.to = new Date(t2).toISOString().slice(0, 10);
          dragZoomStart = null;
          dragZoomCurrent = null;
          dragStartY = null;
          syncInputsAndRefresh();
          return;
        } else if (dist <= 6 && e && eqCanvas) {
          const rect = eqCanvas.getBoundingClientRect();
          const mx = e.clientX - rect.left;
          const my = e.clientY - rect.top;
          if (mx >= 0 && mx <= rect.width && my >= 0 && my <= rect.height) {
            const hit = findChartHitTarget(mx, my) || hoveredHitTarget;
            dragZoomStart = null;
            dragZoomCurrent = null;
            dragStartY = null;
            if (hit) {
              if (hit.auxKey) {
                focusAuxPoint(hit.auxKey, hit.date, hit.iso);
              } else {
                focusMilestone(hit.date, hit.iso, 3);
              }
              return;
            }
          }
        }
      }
      dragZoomStart = null;
      dragZoomCurrent = null;
      dragStartY = null;
    });

    eqCanvas.addEventListener("mouseleave", () => {
      equityHoverIdx = null;
      hoveredHitTarget = null;
      eqCanvas.style.cursor = "crosshair";
      if (latestMetrics) drawEquityChart(latestMetrics);
    });

    eqCanvas.addEventListener("dblclick", () => {
      applyPreset("ALL");
    });

    // Minimap drag/click to reposition window
    const mmCanvas = document.getElementById("minimapCanvas");
    let mmDragging = false;
    function jumpMinimap(e) {
      if (!mmCanvas._minimapMeta) return;
      const rect = mmCanvas.getBoundingClientRect();
      const mx = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
      const { minT, maxT, w } = mmCanvas._minimapMeta;
      const centerT = minT + (mx / w) * (maxT - minT);
      const spanDays = Math.max(1, daysInclusive(state.from, state.to));
      const halfMs = (spanDays * 86400000) / 2;
      const bounds = yearBounds(state.year);
      let d1 = new Date(centerT - halfMs).toISOString().slice(0, 10);
      let d2 = new Date(centerT + halfMs).toISOString().slice(0, 10);
      if (d1 < bounds.min) d1 = bounds.min;
      if (d2 > bounds.max) d2 = bounds.max;
      state.from = d1;
      state.to = d2;
      syncInputsAndRefresh();
    }
    mmCanvas.addEventListener("mousedown", (e) => {
      mmDragging = true;
      jumpMinimap(e);
    });
    window.addEventListener("mousemove", (e) => {
      if (mmDragging) jumpMinimap(e);
    });
    window.addEventListener("mouseup", () => {
      mmDragging = false;
    });

    // Cashflow bar hover
    const flCanvas = document.getElementById("flowCanvas");
    flCanvas.addEventListener("mousemove", (e) => {
      if (!flCanvas._flowGeo) return;
      const rect = flCanvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const { padL, stepX, count } = flCanvas._flowGeo;
      const idx = Math.floor((mx - padL) / stepX);
      if (idx >= 0 && idx < count) {
        flowHoverIdx = idx;
        drawFlowChart(latestMetrics);
      }
    });
    flCanvas.addEventListener("mouseleave", () => {
      flowHoverIdx = null;
      if (latestMetrics) drawFlowChart(latestMetrics);
    });
  }

  // Wire all DOM buttons and inputs
  function bindControls() {
    document.getElementById("playerSelect").addEventListener("change", (e) => {
      switchPlayer(e.target.value, true);
    });

    const folderInput = document.getElementById("folderInput");
    document.getElementById("btnLoadFolder").addEventListener("click", () => {
      folderInput.click();
    });
    folderInput.addEventListener("change", (e) => {
      if (e.target.files && e.target.files.length) {
        handleBrowserFiles(e.target.files);
      }
    });

    document.getElementById("btnTheme").addEventListener("click", () => {
      state.theme = state.theme === "dark" ? "light" : "dark";
      applyTheme();
      refreshAll();
    });

    const btnPins = document.getElementById("btnToggleChartPins");
    if (btnPins) {
      btnPins.addEventListener("click", () => {
        state.showChartMilestones = !state.showChartMilestones;
        localStorage.setItem("wurm_fin_pins", state.showChartMilestones ? "1" : "0");
        btnPins.classList.toggle("active", state.showChartMilestones);
        if (latestMetrics) drawEquityChart(latestMetrics);
      });
    }

    document.querySelectorAll("[data-aux]").forEach((btn) => {
      btn.addEventListener("click", () => {
        toggleAuxSeries(btn.dataset.aux);
      });
    });

    const btnToggleMs = document.getElementById("btnToggleMilestones");
    if (btnToggleMs) {
      btnToggleMs.addEventListener("click", () => {
        state.milestonesExpanded = !state.milestonesExpanded;
        localStorage.setItem("wurm_fin_ms_open", state.milestonesExpanded ? "1" : "0");
        renderMilestonesPanel();
      });
    }

    document.querySelectorAll("#presetStrip .t-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("#presetStrip .t-btn, #monthStrip .t-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        applyPreset(btn.dataset.preset);
      });
    });

    document.querySelectorAll("#monthStrip .t-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("#presetStrip .t-btn, #monthStrip .t-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        const m = Number(btn.dataset.month);
        const yr = state.year === "all" ? 2026 : Number(state.year);
        const mm = String(m).padStart(2, "0");
        state.from = `${yr}-${mm}-01`;
        state.to = lastDayOfMonth(yr, m);
        const bounds = yearBounds(state.year);
        if (state.to > bounds.max && yr === Number(bounds.max.slice(0, 4))) state.to = bounds.max;
        refreshAll();
      });
    });

    document.querySelectorAll("#unitStrip .t-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("#unitStrip .t-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.unit = btn.dataset.unit;
        refreshAll();
      });
    });

    document.querySelectorAll("#flowModeStrip .t-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("#flowModeStrip .t-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.flowMode = btn.dataset.flow;
        drawFlowChart(latestMetrics);
      });
    });

    document.querySelectorAll("#breakdownTabs .t-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("#breakdownTabs .t-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.breakdownTab = btn.dataset.tab;
        renderBreakdownPanel(latestMetrics);
      });
    });

    document.querySelectorAll("#rightTabs .t-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("#rightTabs .t-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.rightTab = btn.dataset.rtab;
        renderRightPanel(latestMetrics);
      });
    });

    document.getElementById("inputFrom").addEventListener("change", (e) => {
      if (e.target.value) {
        state.from = e.target.value;
        syncInputsAndRefresh();
      }
    });
    document.getElementById("inputTo").addEventListener("change", (e) => {
      if (e.target.value) {
        state.to = e.target.value;
        syncInputsAndRefresh();
      }
    });
    document.getElementById("btnSingleDay").addEventListener("click", () => {
      state.to = state.from;
      syncInputsAndRefresh();
    });

    function shiftWindow(dir) {
      const span = daysInclusive(state.from, state.to);
      state.from = shiftDate(state.from, dir * span);
      state.to = shiftDate(state.to, dir * span);
      syncInputsAndRefresh();
    }
    document.getElementById("btnShiftPrev").addEventListener("click", () => shiftWindow(-1));
    document.getElementById("btnShiftNext").addEventListener("click", () => shiftWindow(1));

    // Blotter filters & sorting
    ["fltCategory", "fltDir", "fltExplained", "fltMin", "fltSearch"].forEach((id) => {
      const el = document.getElementById(id);
      el.addEventListener("change", () => renderBlotter(latestMetrics));
      el.addEventListener("input", () => renderBlotter(latestMetrics));
    });

    document.querySelectorAll(".blotter-table thead th.sortable").forEach((th) => {
      th.addEventListener("click", () => {
        const key = th.dataset.sort;
        if (state.sortKey === key) state.sortAsc = !state.sortAsc;
        else {
          state.sortKey = key;
          state.sortAsc = false;
        }
        renderBlotter(latestMetrics);
      });
    });

    // Export CSV
    document.getElementById("btnExportCsv").addEventListener("click", () => {
      const headers = ["DataHora", "Variacao", "VariacaoIron", "Saldo", "SaldoIron", "Janela", "Categoria", "Explicado", "Contraparte", "Contexto"];
      const lines = [headers.join(",")];
      for (const r of currentBlotterRows) {
        const row = [
          fmtDateTimeBR(r.ts),
          r.delta_fmt,
          r.delta_iron,
          r.fmt,
          r.iron,
          r.gap,
          r.category_label,
          r.explained ? "SIM" : "NAO",
          r.counterparty || "",
          r.context,
        ].map((v) => `"${String(v).replace(/"/g, '""')}"`);
        lines.push(row.join(","));
      }
      const csvContent = "\uFEFF" + lines.join("\r\n");
      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const pSlug = (activePlayer || "wurm").toLowerCase();
      a.download = `${pSlug}_wurm_${state.from}_${state.to}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    });

    // Export PNG of main chart
    document.getElementById("btnExportPng").addEventListener("click", () => {
      const canvas = document.getElementById("equityCanvas");
      const url = canvas.toDataURL("image/png");
      const a = document.createElement("a");
      a.href = url;
      const pSlug = (activePlayer || "wurm").toLowerCase();
      a.download = `${pSlug}_patrimonio_${state.from}_${state.to}.png`;
      a.click();
    });

    // Keyboard shortcuts
    window.addEventListener("keydown", (e) => {
      if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "SELECT")) return;
      if (e.key === "[") shiftWindow(-1);
      else if (e.key === "]") shiftWindow(1);
      else if (e.key === "a" || e.key === "A") applyPreset("ALL");
    });

    window.addEventListener("resize", () => {
      if (latestMetrics) {
        drawEquityChart(latestMetrics);
        drawMinimap();
        drawFlowChart(latestMetrics);
      }
    });
  }

  // Boot
  applyTheme();
  currentMilestones = computeCareerMilestones(ALL_RECORDS);
  populatePlayerSelect();
  initCategoryFilter();
  bindControls();
  bindCanvasInteractions();
  const hasHash = readHashState();
  if (!hasHash && ALL_RECORDS.length) {
    const has26 = ALL_RECORDS.some((r) => r.year === 2026);
    state.year = has26 ? 2026 : "all";
    const b = yearBounds(state.year);
    state.from = b.min;
    state.to = b.max;
  } else if (hasHash && ALL_RECORDS.length) {
    // Auto-extend end date when newly parsed days exist right after a saved end-of-dataset hash
    const bCur = yearBounds(state.year);
    const gapToMax = daysBetweenDates(state.to, bCur.max);
    if (gapToMax > 0 && gapToMax <= 14 && (state.year === "all" || state.year === Number(bCur.max.slice(0, 4)))) {
      state.to = bCur.max;
    }
  }
  rebuildYearStrip();
  refreshAll();
})();
