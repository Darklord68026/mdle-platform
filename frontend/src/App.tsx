import { useEffect, useState } from "react";
import init, { generate_pass_preview } from './wasm-pkg/wasm_core'

interface FoyerStatus {
  is_open: boolean;
  staff_note: string;
}

export function App() {
  const [wasmToken, setWasmToken] = useState<string>('Chargement WASM...');
  const [foyer, setFoyer] = useState<FoyerStatus | null>(null);

  useEffect(() => {
    init().then(() => {
      const now = BigInt(Math.floor(Date.now() / 1000));
      setWasmToken(generate_pass_preview('ELEVE_TEST_01', now))
    });

    fetch('http://localhost:3000/api/foyer/status')
      .then((res) => res.json())
      .then((data: FoyerStatus) => setFoyer(data))
      .catch(() => setFoyer({ is_open: false, staff_note: 'API hors ligne' }));
  }, []);

  return (
    <main style={{ fontFamily: 'system-ui', padding: '2rem', maxWidth: '600px' }}>
      <h1>Plateforme MDLE - Stack Check</h1>

      <section style={{ padding: '1rem', border: '1px solid #ccc', marginBottom: '1rem' }}>
        <h2>1. Pont Rust WASM</h2>
        <p>Jeton généré en local : <code>{wasmToken}</code></p>
      </section>

      <section style={{ padding: '1rem', border: '1px solid #ccc' }}>
        <h2>2. API Axum + PostgreSQL</h2>
        <p>Statut Foyer : <strong>{foyer?.is_open ? 'OUVERT' : 'FERME'}</strong></p>
        <p>Note : {foyer?.staff_note}</p>
      </section>
    </main>
  );
}

export default App;