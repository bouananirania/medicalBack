// backend/index.js
const express = require('express');
const path = require('path');
const Database = require('better-sqlite3');
const { randomUUID } = require('crypto');
//const getPort =require('get-port');
const app = express();

app.use(express.json());

// Initialiser la base de données SQLite
const dbPath = path.join(__dirname, 'medical.db');
const db = new Database(dbPath);
function generateId() {
  return randomUUID();
}
// Créer les tables si elles n'existent pas
db.prepare(`CREATE TABLE IF NOT EXISTS patients (
  id TEXT PRIMARY KEY,
  nom TEXT,
  prenom TEXT,
  age INTEGER,
  dateNaissance TEXT,
  numeroTelephone TEXT,
  antecedant TEXT,
  adresse TEXT
)`).run();

db.prepare(`CREATE TABLE IF NOT EXISTS rendezvous (
  id TEXT PRIMARY KEY,
  patientId TEXT,
  date TEXT,
  heure TEXT,
  type TEXT,
  FOREIGN KEY (patientId) REFERENCES patients(id)
)`).run();

db.prepare(`CREATE TABLE IF NOT EXISTS consultations (
  id TEXT PRIMARY KEY,
  patientId TEXT,
  date TEXT,
  remarque TEXT,
  FOREIGN KEY (patientId) REFERENCES patients(id)
)`).run();


// --- Patient Endpoints ---
app.post('/patients', (req, res) => {
  const patient = {
    id: generateId(),
    nom: req.body.nom,
    prenom: req.body.prenom,
    age: req.body.age,
    dateNaissance: req.body.dateNaissance,
    numeroTelephone: req.body.numeroTelephone,
    antecedant: req.body.antecedant,
    adresse: req.body.adresse
  };
  const stmt = db.prepare(`INSERT INTO patients VALUES (@id, @nom, @prenom, @age, @dateNaissance, @numeroTelephone, @antecedant, @adresse)`);
  stmt.run(patient);
  res.status(201).json(patient);
});


app.put('/patients/:id', (req, res) => {
  const fields = ['nom', 'prenom', 'age', 'dateNaissance', 'numeroTelephone', 'antecedant', 'adresse'];
  const updates = fields.map(f => `${f} = @${f}`).join(', ');
  const stmt = db.prepare(`UPDATE patients SET ${updates} WHERE id = @id`);
  stmt.run({ id: req.params.id, ...req.body });
  res.json({ message: 'Patient modifié' });
});

app.delete('/patients/:id', (req, res) => {
  db.prepare(`DELETE FROM patients WHERE id = ?`).run(req.params.id);
  res.json({ message: 'Patient supprimé' });
});
app.get('/patients/recherche', (req, res) => {
  const query = req.query.q || '';
  const stmt = db.prepare(`
    SELECT * FROM patients 
    WHERE nom LIKE ? OR prenom LIKE ? 
    ORDER BY nom ASC
  `);
  const results = stmt.all(`%${query}%`, `%${query}%`);
  res.json(results);
});


// --- Rendez-vous Endpoints ---
app.post('/rendezvous', (req, res) => {
  const rdv = {
    id: generateId(),
    patientId: req.body.patientId,
    date: req.body.date,
    heure: req.body.heure,
    type: req.body.type
  };
  const stmt = db.prepare(`INSERT INTO rendezvous VALUES (@id, @patientId, @date, @heure, @type)`);
  stmt.run(rdv);
  res.status(201).json(rdv);
});

app.put('/rendezvous/:id', (req, res) => {
  const stmt = db.prepare(`UPDATE rendezvous SET patientId=@patientId, date=@date, heure=@heure, type=@type WHERE id=@id`);
  stmt.run({ id: req.params.id, ...req.body });
  res.json({ message: 'Rendez-vous modifié' });
});

app.delete('/rendezvous/:id', (req, res) => {
  db.prepare(`DELETE FROM rendezvous WHERE id = ?`).run(req.params.id);
  res.json({ message: 'Rendez-vous supprimé' });
});
// MODIFICATION DU BACKEND : Ajout de la recherche avec jointure patient + filtre date

// Remplacer l'ancienne route GET /rendezvous par :
app.get('/rendezvous', (req, res) => {
  const q = req.query.q ? `%${req.query.q.toLowerCase()}%` : null;
  const date = req.query.date || null;

  let query = `
    SELECT rendezvous.*, patients.nom, patients.prenom
    FROM rendezvous
    JOIN patients ON rendezvous.patientId = patients.id
  `;

  const conditions = [];
  const params = [];

  if (q) {
    conditions.push('(LOWER(patients.nom) LIKE ? OR LOWER(patients.prenom) LIKE ?)');
    params.push(q, q);
  }
  if (date) {
    conditions.push('rendezvous.date = ?');
    params.push(date);
  }

  if (conditions.length > 0) {
    query += ' WHERE ' + conditions.join(' AND ');
  }

  query += ' ORDER BY rendezvous.date DESC, rendezvous.heure ASC';

  const stmt = db.prepare(query);
  const results = stmt.all(...params);
  res.json(results);
});
// 🔄 Modifier endpoint existant pour ne retourner que les rdv futurs (inclut aujourd'hui)
app.get('/rendezvous-futurs', (req, res) => {
  const today = new Date().toISOString().split('T')[0];
  const stmt = db.prepare(`
    SELECT rendezvous.*, patients.nom, patients.prenom
    FROM rendezvous
    JOIN patients ON rendezvous.patientId = patients.id
    WHERE rendezvous.date >= ?
    ORDER BY rendezvous.date ASC, rendezvous.heure ASC
  `);
  const rdvs = stmt.all(today);
  res.json(rdvs);
});
app.get('/rendezvousearch', (req, res) => {
  const { q = '', date = '' } = req.query;

  const today = new Date().toISOString().split('T')[0]; // yyyy-mm-dd

  let query = `
    SELECT rendezvous.*, patients.nom, patients.prenom 
    FROM rendezvous 
    JOIN patients ON patients.id = rendezvous.patientId 
    WHERE rendezvous.date >= ?
  `;
  const params = [today];

  if (q) {
    query += ` AND (patients.nom LIKE ? OR patients.prenom LIKE ?)`;
    params.push(`%${q}%`, `%${q}%`);
  }

  if (date) {
    query += ` AND rendezvous.date = ?`;
    params.push(date);
  }

  query += ` ORDER BY rendezvous.date ASC, rendezvous.heure ASC`;

  const stmt = db.prepare(query);
  const results = stmt.all(...params);
  res.json(results);
});
app.get('/rendezvousearchistory', (req, res) => {
  const { q = '', date = '' } = req.query;

  const today = new Date().toISOString().split('T')[0]; // yyyy-mm-dd

  let query = `
    SELECT rendezvous.*, patients.nom, patients.prenom 
    FROM rendezvous 
    JOIN patients ON patients.id = rendezvous.patientId 
    WHERE rendezvous.date < ?
  `;
  const params = [today];

  if (q) {
    query += ` AND (patients.nom LIKE ? OR patients.prenom LIKE ?)`;
    params.push(`%${q}%`, `%${q}%`);
  }

  if (date) {
    query += ` AND rendezvous.date = ?`;
    params.push(date);
  }

  query += ` ORDER BY rendezvous.date DESC, rendezvous.heure ASC`;

  const stmt = db.prepare(query);
  const results = stmt.all(...params);
  res.json(results);
});


// --- Consultation Endpoints ---
app.post('/consultations', (req, res) => {
  const consultation = {
    id: generateId(),
    patientId: req.body.patientId,
    date: req.body.date,
    remarque: req.body.remarque
  };
  const stmt = db.prepare(`INSERT INTO consultations VALUES (@id, @patientId, @date, @remarque)`);
  stmt.run(consultation);
  res.status(201).json(consultation);
});


app.get('/consultations/:patientId', (req, res) => {
  const stmt = db.prepare(`SELECT * FROM consultations WHERE patientId = ? ORDER BY date DESC`);
  const consultations = stmt.all(req.params.patientId);
  res.json(consultations);
});

// --- Rendez-vous du jour ---
app.get('/rendezvous-jour', (req, res) => {
  const today = new Date().toISOString().split('T')[0];

  const stmt = db.prepare(`
    SELECT 
      rendezvous.*, 
      patients.nom, 
      patients.prenom
    FROM 
      rendezvous
    JOIN 
      patients ON patients.id = rendezvous.patientId
    WHERE 
      rendezvous.date = ?
    ORDER BY 
      rendezvous.heure ASC
  `);
  // 🕓 Nouvel endpoint pour l'historique (rendez-vous passés uniquement)
app.get('/rendezvous-historique', (req, res) => {
  const today = new Date().toISOString().split('T')[0];
  const stmt = db.prepare(`
    SELECT rendezvous.*, patients.nom, patients.prenom
    FROM rendezvous
    JOIN patients ON rendezvous.patientId = patients.id
    WHERE rendezvous.date < ?
    ORDER BY rendezvous.date DESC, rendezvous.heure DESC
  `);
  const rdvs = stmt.all(today);
  res.json(rdvs);
});


  const rdvs = stmt.all(today);
  res.json(rdvs);
});


// --- Lancer le serveur sur un port libre ---
  const PORT = process.env.PORT ||4000;
  app.listen(PORT, () => {
    console.log(`Backend Node.js avec SQLite en écoute sur http://localhost:${PORT}`);
  });

