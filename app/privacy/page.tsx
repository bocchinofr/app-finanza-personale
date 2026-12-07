// app/privacy/page.tsx
// Informativa privacy pubblica (raggiungibile anche senza login: /privacy).
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Informativa privacy · Nucleo Finanza Personale' }

// ⚠️ Metti qui la mail che leggi davvero.
const CONTATTO = 'appfinanzapersonale.alert@gmail.com'
const AGGIORNATA = '7 dicembre 2026'

function Sezione({ titolo, children }: { titolo: string; children: React.ReactNode }) {
  return (
    <section className="card">
      <h2 className="text-sm font-semibold text-gray-900 mb-2">{titolo}</h2>
      <div className="space-y-2 text-sm leading-relaxed text-gray-600">{children}</div>
    </section>
  )
}

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-surface-50 px-4 py-10">
      <div className="mx-auto w-full max-w-2xl space-y-4">
        <header className="mb-2">
          <a href="/dashboard" className="text-xs text-brand-600 hover:underline">← Torna all&apos;app</a>
          <h1 className="mt-3 text-2xl font-semibold text-gray-900">Informativa privacy</h1>
          <p className="mt-1 text-xs text-gray-400">Nucleo Finanza Personale · aggiornata il {AGGIORNATA}</p>
        </header>

        <div className="rounded-xl border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-900">
          In breve: l&apos;app è un progetto personale usato da amici e familiari. I tuoi numeri non vengono venduti
          né condivisi, gli altri utenti non li vedono, e puoi scaricarli o cancellarli quando vuoi dal Profilo.
        </div>

        <Sezione titolo="Chi gestisce i dati">
          <p>L&apos;app è gestita a titolo personale dal suo sviluppatore (non è un servizio commerciale). Per qualsiasi richiesta: <a className="text-brand-600 hover:underline" href={`mailto:${CONTATTO}`}>{CONTATTO}</a>.</p>
        </Sezione>

        <Sezione titolo="Quali dati salviamo">
          <ul className="list-disc space-y-1 pl-5">
            <li>Account: email e password (la password è conservata solo in forma cifrata dal servizio di accesso).</li>
            <li>Profilo: nome, data di nascita, situazione lavorativa, obiettivi, risposte al questionario di rischio, piano e regole.</li>
            <li>Dati finanziari che inserisci o carichi dal template: portafoglio, movimenti, liquidità, storici, impostazioni FIRE, soglie di alert e notifiche.</li>
          </ul>
          <p>Non chiediamo numeri di conto, IBAN, codici fiscali né credenziali bancarie. Non usiamo strumenti di analisi o pubblicità.</p>
        </Sezione>

        <Sezione titolo="Perché li usiamo">
          <p>Solo per far funzionare l&apos;app: mostrarti patrimonio e calcoli, inviarti gli alert che hai attivato e, se non l&apos;hai disattivata nel Profilo, la newsletter con le novità.</p>
        </Sezione>

        <Sezione titolo="Chi può vederli">
          <p>Ogni utente vede solo i propri dati: l&apos;accesso è limitato per account a livello di database.</p>
          <p>Per essere trasparenti: chi gestisce l&apos;app ha accesso tecnico al database per la manutenzione e potrebbe, in teoria, leggere i dati. Si impegna a non consultarli se non per risolvere un problema che gli segnali.</p>
          <p>I dati non sono crittografati end-to-end: servono al server per calcolare gli alert e gli snapshot automatici.</p>
        </Sezione>

        <Sezione titolo="Dove sono conservati e chi li tratta">
          <ul className="list-disc space-y-1 pl-5">
            <li>Database e accesso: Supabase.</li>
            <li>Sito e funzioni automatiche: Vercel (con attività pianificate su GitHub Actions, che non contengono tuoi dati).</li>
            <li>Email di alert e newsletter: Gmail (il tuo indirizzo email viene usato solo per inviarti i messaggi).</li>
            <li>Prezzi e indicatori di mercato: Yahoo Finance e FRED. Ricevono solo i ticker degli strumenti, mai i tuoi dati personali o i tuoi importi.</li>
            <li>Google Sheets: solo se usi la sincronizzazione dal foglio, l&apos;app legge (in sola lettura) il foglio che indichi.</li>
          </ul>
          <p>I fornitori possono trattare i dati su server anche fuori dall&apos;Italia, con le garanzie previste dai rispettivi contratti.</p>
          <p>Il testo del prompt per l&apos;AI nella sezione Analisi viene generato sul tuo dispositivo: lo copi tu, se vuoi, in un servizio esterno. L&apos;app non lo invia a nessuno.</p>
        </Sezione>

        <Sezione titolo="Cookie">
          <p>Usiamo solo il cookie tecnico di sessione necessario per tenerti collegato, e qualche preferenza dell&apos;interfaccia salvata nel browser (ad esempio la barra laterale chiusa). Nessun cookie di profilazione.</p>
        </Sezione>

        <Sezione titolo="Per quanto tempo">
          <p>Finché mantieni l&apos;account. Se lo elimini, dati e accesso vengono cancellati definitivamente dall&apos;app; eventuali copie di sicurezza dei fornitori scadono secondo i loro tempi.</p>
        </Sezione>

        <Sezione titolo="I tuoi diritti">
          <p>Puoi accedere ai tuoi dati, correggerli, scaricarne una copia ed eliminarli. Dal Profilo → <em>Privacy e dati</em> puoi scaricare il file JSON ed eliminare l&apos;account. Per tutto il resto scrivi a {CONTATTO}. Hai inoltre diritto di rivolgerti al Garante per la protezione dei dati personali.</p>
        </Sezione>

        <Sezione titolo="Nota importante">
          <p>I calcoli e le analisi dell&apos;app hanno scopo informativo e non sono consulenza finanziaria, fiscale o legale.</p>
        </Sezione>
      </div>
    </main>
  )
}
