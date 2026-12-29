// "Crea libretto": i libretti di campo, VdB e annuali che i capi compongono sul sito.
// Il disegno delle pagine e il PDF li fa il browser (vedi agescipalermo11/src/app/crea-libretto):
// qui si tengono solo le scelte (un JSON, cifrato) e le immagini (file cifrati, fuori dalle
// cartelle pubbliche, perché possono esserci foto di ragazzi). Li vedono solo capi e capigruppo.
const express = require('express');
const crypto = require('crypto');
const path = require('path');

const CARTELLA = path.join(__dirname, 'documenti-riservati', 'libretti');
const MAX_LIBRETTI = 200;
const MAX_IMMAGINI = 3000;
const MAX_PAGINE = 200;
const MAX_NOME = 120;
const MB = 1024 * 1024;
const MAX_BYTE_IMMAGINE = 8 * MB;
const MAX_BYTE_DATI = 2 * MB;
const ID_IMMAGINE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ADESSO = `to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`;

/** I primi byte dicono che cos'è davvero il file (non il nome, né quello che dichiara chi lo manda). */
function tipoImmagine(b) {
    if (b.subarray(0, 3).equals(Buffer.from([0xFF, 0xD8, 0xFF]))) return 'image/jpeg';
    if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]))) return 'image/png';
    return null;
}

/** Nome e contenuto del libretto, puliti; { errore } se non vanno. */
function leggi(body) {
    const nome = String(body?.nome ?? '').replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, MAX_NOME);
    if (!nome) return { errore: 'Dai un nome al libretto.' };
    const dati = body?.dati;
    if (!dati || typeof dati !== 'object' || !Array.isArray(dati.pagine)
        || dati.pagine.length < 2 || !dati.pagine.every(p => p && typeof p === 'object'))
        return { errore: 'Il libretto non è valido.' };
    if (dati.pagine.length > MAX_PAGINE) return { errore: `Un libretto può avere al massimo ${MAX_PAGINE} pagine.` };
    const testo = JSON.stringify(dati);
    if (Buffer.byteLength(testo) > MAX_BYTE_DATI) return { errore: 'Il libretto è troppo grande.' };
    return { nome, testo, pagine: dati.pagine.length };
}

module.exports = function rotteLibretti(app, { verificaRuolo, dbGet, dbAll, dbRun, erroreInterno, archivio, cripta, criptaFile, decriptaFile, ogniGiorno }) {
    archivio.prepara(CARTELLA, { mode: 0o700 });
    const capi = verificaRuolo('capo', 'admin');
    const COLONNE = `l.id, l.nome, l.pagine, l.versione, l.data_creazione, l.data_modifica, u.nome AS autore_nome, u.cognome AS autore_cognome`;
    const DA = `FROM libretto l LEFT JOIN utenti u ON u.id = l.rif_modificato_da`;

    const pubblico = (l) => ({
        id: l.id, nome: l.nome, pagine: l.pagine, versione: l.versione, data_modifica: l.data_modifica,
        autore: l.autore_nome ? `${l.autore_nome} ${l.autore_cognome}` : null,
        ...(l.dati !== undefined ? { dati: JSON.parse(l.dati) } : {}),
    });
    const uno = (id) => dbGet(`SELECT ${COLONNE}, l.dati ${DA} WHERE l.id = ?`, [id]);
    const numero = (v) => /^\d{1,9}$/.test(v) ? Number(v) : 0;
    const NON_CE = { error: "Questo libretto non c'è più." };

    // ---------- Le immagini (prima delle rotte con :id) ----------

    app.post('/api/libretti/immagini', capi, express.raw({ type: () => true, limit: MAX_BYTE_IMMAGINE, inflate: false }), async (req, res) => {
        const dati = Buffer.isBuffer(req.body) ? req.body : null;
        const tipo = dati && tipoImmagine(dati);
        if (!tipo) return res.status(400).json({ error: "Il file non è un'immagine JPG o PNG." });
        try {
            const { quante } = await dbGet(`SELECT COUNT(*) AS quante FROM libretto_immagine`);
            if (Number(quante) >= MAX_IMMAGINI)
                return res.status(400).json({ error: 'Ci sono troppe immagini nei libretti: elimina qualche libretto vecchio.' });
            const id = crypto.randomUUID();
            await archivio.scrivi(CARTELLA, `${id}.cif`, criptaFile(dati), { mode: 0o600 });
            try {
                await dbRun(`INSERT INTO libretto_immagine (id, tipo, dimensione, rif_autore) VALUES (?, ?, ?, ?)`,
                    [id, tipo, dati.length, req.user.id]);
            } catch (err) {
                archivio.elimina(CARTELLA, `${id}.cif`);
                throw err;
            }
            res.status(201).json({ id });
        } catch (err) {
            erroreInterno(res, err);
        }
    });

    app.get('/api/libretti/immagini/:id', capi, async (req, res) => {
        if (!ID_IMMAGINE.test(req.params.id)) return res.status(404).json({ error: 'Immagine non trovata.' });
        try {
            const riga = await dbGet(`SELECT id, tipo FROM libretto_immagine WHERE id = ?`, [req.params.id]);
            if (!riga) return res.status(404).json({ error: 'Immagine non trovata.' });
            let dati;
            try {
                dati = decriptaFile(await archivio.leggi(CARTELLA, `${riga.id}.cif`));
            } catch {
                return res.status(404).json({ error: "Il file dell'immagine non c'è più." });
            }
            res.setHeader('Content-Type', riga.tipo);
            res.setHeader('Cache-Control', 'no-store');
            archivio.inviaDati(res, dati);
        } catch (err) {
            erroreInterno(res, err);
        }
    });

    // ---------- I libretti ----------

    app.get('/api/libretti', capi, async (req, res) => {
        try {
            const righe = await dbAll(`SELECT ${COLONNE} ${DA} ORDER BY l.data_modifica DESC, l.id DESC`);
            res.json({ libretti: righe.map(pubblico) });
        } catch (err) {
            erroreInterno(res, err);
        }
    });

    app.get('/api/libretti/:id', capi, async (req, res) => {
        try {
            const l = await uno(numero(req.params.id));
            if (!l) return res.status(404).json(NON_CE);
            res.json({ libretto: pubblico(l) });
        } catch (err) {
            erroreInterno(res, err);
        }
    });

    app.post('/api/libretti', capi, async (req, res) => {
        const { nome, testo, pagine, errore } = leggi(req.body);
        if (errore) return res.status(400).json({ error: errore });
        try {
            const { quanti } = await dbGet(`SELECT COUNT(*) AS quanti FROM libretto`);
            if (Number(quanti) >= MAX_LIBRETTI)
                return res.status(400).json({ error: `Ci sono già ${MAX_LIBRETTI} libretti: elimina qualcuno vecchio.` });
            const esito = await dbRun(`INSERT INTO libretto (nome, dati, pagine, rif_autore, rif_modificato_da) VALUES (?, ?, ?, ?, ?)`,
                [cripta(nome), cripta(testo), pagine, req.user.id, req.user.id]);
            const { dati, ...resto } = pubblico(await uno(esito.lastID));
            res.status(201).json({ libretto: resto });
        } catch (err) {
            erroreInterno(res, err);
        }
    });

    // Si salva solo se nel frattempo nessun altro ha salvato: chi manda dice da quale versione è
    // partito. Se non è più quella, 409: il lavoro dell'altro non si cancella mai in silenzio.
    app.put('/api/libretti/:id', capi, async (req, res) => {
        const { nome, testo, pagine, errore } = leggi(req.body);
        if (errore) return res.status(400).json({ error: errore });
        const versione = Number(req.body.versione);
        if (!Number.isInteger(versione)) return res.status(400).json({ error: 'Manca la versione del libretto.' });
        const id = numero(req.params.id);
        try {
            const esito = await dbRun(`UPDATE libretto SET nome = ?, dati = ?, pagine = ?, versione = versione + 1,
                                       rif_modificato_da = ?, data_modifica = ${ADESSO}
                                       WHERE id = ? AND versione = ?`, [cripta(nome), cripta(testo), pagine, req.user.id, id, versione]);
            if (esito.changes === 0) {
                const l = await uno(id);
                if (!l) return res.status(404).json(NON_CE);
                const { dati, ...resto } = pubblico(l);
                return res.status(409).json({ error: 'Nel frattempo questo libretto è stato cambiato.', libretto: resto });
            }
            res.json({ versione: versione + 1 });
        } catch (err) {
            erroreInterno(res, err);
        }
    });

    // La copia usa le stesse immagini: i file restano finché almeno un libretto li usa.
    app.post('/api/libretti/:id/duplica', capi, async (req, res) => {
        try {
            const { quanti } = await dbGet(`SELECT COUNT(*) AS quanti FROM libretto`);
            if (Number(quanti) >= MAX_LIBRETTI)
                return res.status(400).json({ error: `Ci sono già ${MAX_LIBRETTI} libretti: elimina qualcuno vecchio.` });
            const l = await uno(numero(req.params.id));
            if (!l) return res.status(404).json(NON_CE);
            const nome = `${l.nome.slice(0, MAX_NOME - 8)} (copia)`;
            const esito = await dbRun(`INSERT INTO libretto (nome, dati, pagine, rif_autore, rif_modificato_da) VALUES (?, ?, ?, ?, ?)`,
                [cripta(nome), cripta(l.dati), l.pagine, req.user.id, req.user.id]);
            const { dati, ...resto } = pubblico(await uno(esito.lastID));
            res.status(201).json({ libretto: resto });
        } catch (err) {
            erroreInterno(res, err);
        }
    });

    app.delete('/api/libretti/:id', capi, async (req, res) => {
        try {
            const esito = await dbRun(`DELETE FROM libretto WHERE id = ?`, [numero(req.params.id)]);
            if (esito.changes === 0) return res.status(404).json(NON_CE);
            res.json({ message: 'Libretto eliminato.' });
        } catch (err) {
            erroreInterno(res, err);
        }
    });

    /**
     * Ogni giorno si tolgono le immagini che nessun libretto usa più. Si aspettano due giorni:
     * un'immagine appena caricata potrebbe non essere ancora salvata, o tornare con "Annulla".
     */
    async function pulisciImmagini() {
        try {
            const vecchie = await dbAll(`SELECT id FROM libretto_immagine
                WHERE data_creazione < to_char((now() - interval '2 days') AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`);
            if (!vecchie.length) return;
            const usate = new Set();
            for (const l of await dbAll(`SELECT dati FROM libretto`))
                for (const [id] of l.dati.matchAll(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g)) usate.add(id);
            for (const { id } of vecchie) {
                if (usate.has(id)) continue;
                await dbRun(`DELETE FROM libretto_immagine WHERE id = ?`, [id]);
                archivio.elimina(CARTELLA, `${id}.cif`);
            }
        } catch (err) {
            console.error('❌ Pulizia delle immagini dei libretti:', err.message);
        }
    }
    ogniGiorno(pulisciImmagini, 90 * 1000);
};
