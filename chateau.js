/* Vue du Château — coupe transversale pilotée par le snapshot SSE. */

"use strict";

// Base API (tunnel public ou vide=même origine). Relie Vue du Château à la même source que Surveillance.
const API_BASE = (typeof window !== "undefined" && window.CHATEAU_API_BASE) ? String(window.CHATEAU_API_BASE).replace(/\/+$/, "") : "";
// Header exige par localtunnel pour eviter la page anti-abus 511 (cross-origin).
const ENTETES_API = { "bypass-tunnel-reminder": "true" };

const element = (id) => document.getElementById(id);
const LARGEUR_SCENE = 800;
const HAUTEUR_SCENE = 500;
// Durée pendant laquelle un handoff terminé reste visible dans la scène.
const TRACEE_ECHANGE = 120000;
// Durée pendant laquelle le texte d'une communication reste dans sa bulle.
const DUREE_BULLE = 6000;
// Durée maximale d'une bulle pour une tâche restée "en cours" sans résultat.
const DUREE_BULLE_EN_COURS = 60000;

const ZONES = {
  n0: {
    label: "Accueil · niveau 0", x: 210, y: 345,
    entree: [250, 330], sortie: [250, 330], z: 12,
    slots: { Sen: [300, 424] },
  },
  n1: {
    label: "Pilotage · niveau 1", x: 300, y: 225,
    entree: [250, 330], sortie: [330, 205], z: 22,
    slots: { Calcifere: [230, 316] },
  },
  n2: {
    label: "Ateliers · niveau 2", x: 300, y: 70,
    entree: [330, 205], sortie: [330, 205], z: 32,
    slots: { Sophie: [170, 197], Marco: [320, 197], Hinn: [470, 197] },
  },
  foret: {
    label: "Forêt", x: 675, y: 285,
    entree: [540, 380], sortie: [540, 380], z: 6,
    exterieure: true, slots: { Totoro: [650, 405], Shishigami: [745, 385] },
  },
  ciel: {
    label: "Ciel", x: 675, y: 45,
    entree: [545, 120], sortie: [545, 120], z: 7,
    ciel: true, slots: { Haku: [690, 100] },
  },
};

const REPAIRES = {
  escalier01: [250, 330],
  escalier12: [330, 205],
  passerelle: [545, 120],
  cheminForet: [540, 380],
};


const LIBELLES = {
  "en tache": "en tâche",
  "en action": "en action",
  "en cours": "en cours",
  "interrompue": "interrompue",
  "terminée": "terminée",
  "erreur": "erreur",
  "actif": "actif",
  "au repos": "au repos",
  "hors service": "hors service",
  "activite": "activité",
  "statut": "statut",
};
const CLASSES = {
  "en cours": "warn",
  "interrompue": "warn",
  "en action": "warn",
  "terminée": "ok",
  "erreur": "error",
  "activite": "neutre",
  "statut": "ok",
};
// Classe de liseré du journal, sans incidence sur le traitement des tâches.
const STATUTS = {
  "actif": "actif",
  "terminée": "actif",
  "statut": "actif",
  "en action": "action",
  "en cours": "action",
  "en tache": "tache",
  "en tâche": "tache",
  "activite": "tache",
  "interrompue": "repos",
  "au repos": "repos",
  "erreur": "erreur",
  "hors service": "hors",
};
const etat = { snapshot: null, repli: null, positions: {} };
const supporteOffset = typeof CSS !== "undefined" && CSS.supports
  && CSS.supports("offset-path", 'path("M 0 0 L 1 1")');
const renduActif = typeof RenduChateau !== "undefined"
  && RenduChateau.initialiser(element("rendu-scene"));

function echapper(valeur) {
  return String(valeur ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function heure(horodatage) {
  if (!horodatage) return "-";
  const partie = String(horodatage).split("T")[1] || "";
  return partie.slice(0, 8) || "-";
}

function appliquerModeNuit(actif) {
  document.body.classList.toggle("mode-nuit", actif);
  element("bouton-mode").textContent = actif ? "Mode jour" : "Mode nuit";
  localStorage.setItem("tableau-bord-mode-nuit", String(actif));
  if (renduActif) RenduChateau.definirModeNuit(actif);
}

element("bouton-mode").addEventListener("click", () => {
  appliquerModeNuit(!document.body.classList.contains("mode-nuit"));
});
appliquerModeNuit(localStorage.getItem("tableau-bord-mode-nuit") === "true");

function renduZones() {
  element("zones").innerHTML = Object.entries(ZONES).map(([cle, zone]) => {
    const classe = zone.ciel ? "zone--ciel" : zone.exterieure ? "zone--exterieure" : "";
    return `<div class="zone ${classe}" style="left:${zone.x}px;top:${zone.y}px">${echapper(zone.label)}</div>`;
  }).join("");
}

function zoneDeBase(nom) {
  if (nom === "Sen") return "n0";
  if (nom === "Calcifere") return "n1";
  return "n2";
}

function zoneAction(nom) {
  if (nom === "Totoro" || nom === "Shishigami") return "foret";
  if (nom === "Haku") return "ciel";
  return zoneDeBase(nom);
}

function zoneFixe(nom) {
  if (nom === "Totoro" || nom === "Shishigami") return "foret";
  if (nom === "Haku") return "ciel";
  return null;
}

function zoneCourante(nom, tache, etatAgent) {
  const fixe = zoneFixe(nom);
  if (fixe) return fixe;
  if (tache) return zoneAction(String(tache.target || ""));
  return zoneDeBase(nom);
}

function enAction(etatAgent) {
  return etatAgent === "en tache" || etatAgent === "en action";
}

function tachesRecentes(snapshot, maintenant = Date.now()) {
  return (snapshot.tasks || []).filter((tache) => {
    const horodatage = Date.parse(tache.ended_ts || tache.started_ts || tache.ts || "");
    return Number.isFinite(horodatage) && maintenant - horodatage <= TRACEE_ECHANGE;
  });
}

function traceAgent(nom, taches) {
  return taches.find((tache) => tache.agent === nom || tache.target === nom) || null;
}

function horodatageTache(tache) {
  return Date.parse(tache.ended_ts || tache.started_ts || tache.ts || "");
}

function messageRecent(nom, snapshot, maintenant = Date.now()) {
  for (const tache of snapshot.tasks || []) {
    if (tache.agent !== nom && tache.target !== nom) continue;
    if (!tache.preview) continue;
    const horodatage = horodatageTache(tache);
    const limite = tache.state === "en cours" ? DUREE_BULLE_EN_COURS : DUREE_BULLE;
    const recent = Number.isFinite(horodatage)
      && maintenant - horodatage <= limite && maintenant >= horodatage;
    if (recent) return tache;
  }
  return null;
}

// Haku traverse le ciel de gauche à droite, puis revient ; le repère logique reste ciel.
function pointVolHaku() {
  const cycle = 18000;
  // Vol continu vers la droite ; retour à gauche par boucle hors champ, jamais en marche arrière.
  const progression = (Date.now() % cycle) / cycle;
  const x = -110 + Math.round(progression * 1020);
  const y = 92 + Math.round(Math.sin(progression * Math.PI * 2) * 10);
  return [x, y];
}

function pointZone(zone, index, nom, tache, etatAgent, trace = null) {
  const donnees = ZONES[zone];
  const slots = donnees.slots;
  if (nom === "Haku" && zone === "ciel") return pointVolHaku();
  const cible = tache ? String(tache.target || "") : "";
  const resident = Boolean(nom && slots[nom]);
  // Les habitants du ciel et de la forêt restent dans leur espace, même en action.
  if (resident && zoneFixe(nom)) {
    if ((!tache && !enAction(etatAgent)) || (tache && cible === nom)) {
      return [slots[nom][0], slots[nom][1]];
    }
    const local = ((index % 8) - 3) * 4;
    return [slots[nom][0] + local, slots[nom][1] - 4];
  }
  // Le résident au repos garde sa place ; l'activité le déplace vers l'entrée.
  if (resident && !tache && !enAction(etatAgent)) {
    return [slots[nom][0], slots[nom][1]];
  }
  if (resident && tache && cible === nom) {
    if (trace) {
      const local = ((index % 8) - 3) * 6;
      return [slots[nom][0] + local, slots[nom][1] - 14];
    }
    return [slots[nom][0], slots[nom][1]];
  }
  const entree = donnees.entree || [donnees.x, donnees.y];
  const decalage = ((index % 8) - 3) * 12;
  return [entree[0] + decalage, entree[1] - 6];
}

function niveau(zone) {
  if (zone === "n0") return 0;
  if (zone === "n1") return 1;
  return 2;
}

function pointsTrajet(source, cible, depart, arrivee) {
  if (source === cible) {
    return [depart, [depart[0] + 6, depart[1] - 4], arrivee];
  }
  const points = [depart, ZONES[source].sortie];
  const debut = niveau(source);
  const fin = niveau(cible);
  if (debut < fin) {
    if (debut <= 0 && fin >= 1) points.push(REPAIRES.escalier01);
    if (debut <= 1 && fin >= 2) points.push(REPAIRES.escalier12);
  } else {
    if (debut >= 2 && fin <= 1) points.push(REPAIRES.escalier12);
    if (debut >= 1 && fin <= 0) points.push(REPAIRES.escalier01);
  }
  if (source === "ciel" || cible === "ciel") points.push(REPAIRES.passerelle);
  if (source === "foret" || cible === "foret") points.push(REPAIRES.cheminForet);
  points.push(ZONES[cible].entree, arrivee);
  return points;
}

function cheminCss(points) {
  const corps = points.map((point, index) => `${index ? "L" : "M"} ${point[0]} ${point[1]}`).join(" ");
  return `path("${corps}")`;
}

function deplacer(noeud, source, cible, depart, arrivee, points) {
  const chemin = cheminCss(points || pointsTrajet(source, cible, depart, arrivee));
  const change = source !== cible;
  if (!supporteOffset) {
    noeud.classList.remove("en-deplacement");
    noeud.style.left = `${arrivee[0]}px`;
    noeud.style.top = `${arrivee[1]}px`;
    return;
  }
  noeud.classList.remove("en-deplacement");
  noeud.style.offsetPath = chemin;
  if (change) {
    noeud.style.offsetDistance = "0%";
    void noeud.offsetWidth;
    noeud.classList.add("en-deplacement");
    const terminer = () => {
      noeud.classList.remove("en-deplacement");
      noeud.style.offsetDistance = "100%";
      noeud.removeEventListener("animationend", terminer);
    };
    noeud.addEventListener("animationend", terminer);
  } else {
    noeud.style.offsetDistance = "100%";
  }
}

function renduPersonnages(snapshot) {
  const agents = snapshot.agents || [];
  const presence = {};
  const traces = tachesRecentes(snapshot);
  const messages = new Map(agents.map((agent) => [agent.agent, messageRecent(agent.agent, snapshot)]));
  const bullesVisibles = new Set(
    [...messages.entries()]
      .filter(([, tache]) => tache)
      .sort((a, b) => horodatageTache(b[1]) - horodatageTache(a[1]))
      .slice(0, 2)
      .map(([nom]) => nom)
  );

  agents.forEach((agent) => {
    const trace = agent.tache ? null : traceAgent(agent.agent, traces);
    const zone = zoneCourante(agent.agent, agent.tache || trace, agent.etat);
    (presence[zone] ||= []).push(agent.agent);
  });

  const conteneur = element("personnages");
  agents.forEach((agent) => {
    const tache = agent.tache;
    const trace = tache ? null : traceAgent(agent.agent, traces);
    const tacheVisuelle = tache || trace;
    const etatVisuel = !tache && trace ? "en action" : agent.etat;
    const zone = zoneCourante(agent.agent, tacheVisuelle, etatVisuel);
    const zoneDonnees = ZONES[zone];
    const index = (presence[zone] || []).indexOf(agent.agent);
    const arrivee = pointZone(zone, index, agent.agent, tacheVisuelle, etatVisuel, trace);
    const precedent = etat.positions[agent.agent];
    let depart = precedent ? precedent.point : arrivee;
    // Haku boucle par la gauche : on téléporte, sans animation en sens inverse.
    const sautHaku = agent.agent === "Haku" && precedent
      && arrivee[0] < depart[0] - 300;
    if (sautHaku) depart = arrivee;

    let noeud = conteneur.querySelector(`[data-agent="${agent.agent}"]`);
    if (!noeud) {
      noeud = document.createElement("div");
      noeud.className = "personnage";
      noeud.dataset.agent = agent.agent;
      noeud.innerHTML = `
        <div class="porteur">
          <img class="corps" alt="">
          <div class="bulle"></div>
          <div class="etiquette"><span class="nom"></span></div>
        </div>`;
      conteneur.appendChild(noeud);
    }

    noeud.className = `personnage etat-${String(agent.etat).replaceAll(" ", "-")}`;
    if (!supporteOffset) noeud.classList.add("sans-offset");
    noeud.style.zIndex = zoneDonnees.z;
    const source = precedent ? precedent.zone : zone;
    const points = sautHaku ? [arrivee, arrivee] : pointsTrajet(source, zone, depart, arrivee);
    deplacer(noeud, source, zone, depart, arrivee, points);
    if (renduActif) {
      RenduChateau.definirCible(agent.agent, points, etatVisuel, zoneDonnees.z, sautHaku);
    }
    etat.positions[agent.agent] = { zone, point: arrivee };

    const cle = String(agent.agent).toLowerCase();
    noeud.querySelector(".corps").src = `assets/sprites/${cle}.svg`;
    noeud.querySelector(".corps").alt = `Sprite de ${agent.agent}`;
    noeud.querySelector(".nom").textContent = agent.agent;

    const libelle = LIBELLES[agent.etat] || agent.etat;
    if (tache) {
      const cible = tache.target && tache.target !== agent.agent ? ` → ${tache.target}` : "";
      noeud.title = `${agent.role} — ${libelle} — ${tache.agent}${cible} : ${String(tache.preview || "").slice(0, 80)}`;
    } else if (trace) {
      const cible = trace.target && trace.target !== agent.agent ? ` → ${trace.target}` : "";
      noeud.title = `${agent.role} — ${libelle} — échange récent : ${trace.agent}${cible}`;
    } else if (agent.etat === "erreur") {
      noeud.title = `${agent.role} — ${agent.erreurs_24h} erreur(s) sur 24 h`;
    } else {
      noeud.title = `${agent.role} — ${libelle}`;
    }

    const bulle = noeud.querySelector(".bulle");
    const message = bullesVisibles.has(agent.agent) ? messages.get(agent.agent) : null;
    const texte = message ? String(message.preview || "").replace(/\s+/g, " ").trim() : "";
    bulle.textContent = texte ? texte.slice(0, 90) : "";
    bulle.title = texte;
    bulle.classList.toggle("visible", Boolean(texte));
  });
}

function renduJournal(snapshot) {
  const taches = [...(snapshot.tasks || [])].sort(
    (a, b) => Date.parse(a.ts || 0) - Date.parse(b.ts || 0)
  );
  const conteneur = element("journal-taches");
  if (!taches.length) {
    conteneur.innerHTML = '<p class="vide">Aucune tâche collectée.</p>';
    return;
  }
  const presDuBas = conteneur.scrollHeight - conteneur.scrollTop - conteneur.clientHeight < 48;
  conteneur.innerHTML = taches.map((tache, index) => {
    const libelle = LIBELLES[tache.state] || tache.state;
    const classe = CLASSES[tache.state] || "neutre";
    const statut = STATUTS[tache.state] || "tache";
    const cible = tache.target ? ` → ${echapper(tache.target)}` : "";
    const duree = tache.duration === null || tache.duration === undefined
      ? "-" : `${tache.duration} s`;
    return `
      <div class="tache tache--${statut}">
        <div class="ligne">
          <span class="etape">${String(index + 1).padStart(2, "0")}</span>
          <span class="horodatage">${echapper(heure(tache.ts))}</span>
          <span class="badge ${classe}">${echapper(tache.origin)}</span>
          <span class="acteur">${echapper(tache.agent)}${cible}</span>
          <span class="badge ${classe}">${echapper(libelle)}</span>
          <span class="duree">${echapper(duree)}</span>
        </div>
        <div class="extrait">${echapper(tache.preview)}</div>
      </div>`;
  }).join("");
  if (presDuBas) conteneur.scrollTop = conteneur.scrollHeight;
}

function renduResume(snapshot) {
  const stats = snapshot.stats || {};
  const agents = snapshot.agents || [];
  element("valeur-services").textContent = `${stats.services_up ?? "-"}/${stats.services_total ?? "-"}`;
  element("valeur-personnages").textContent = agents.filter((agent) => agent.etat === "en tache").length;
  element("valeur-taches").textContent = (snapshot.tasks || []).length;
  element("valeur-echanges").textContent = tachesRecentes(snapshot).length;
  element("valeur-erreurs").textContent = stats.errors_24h ?? "-";
  element("valeur-maj").textContent = heure(snapshot.ts);
}

function rendu(snapshot) {
  if (!snapshot || typeof snapshot !== "object") return;
  etat.snapshot = snapshot;
  if (renduActif) RenduChateau.definirDonnees(snapshot);
  renduResume(snapshot);
  renduPersonnages(snapshot);
  renduJournal(snapshot);
}

function connexion(active, texte) {
  const indicateur = element("etat-connexion");
  indicateur.textContent = texte;
  indicateur.classList.toggle("actif", active);
  indicateur.classList.toggle("inactif", !active);
}

function demarrerRepli() {
  if (etat.repli) return;
  const lire = async () => {
    try {
      const reponse = await fetch(API_BASE + "/api/snapshot", { cache: "no-store", headers: ENTETES_API });
      if (reponse.ok) rendu(await reponse.json());
    } catch (_) {
      connexion(false, "repli indisponible");
    }
  };
  lire();
  etat.repli = setInterval(lire, 3000);
}

function arreterRepli() {
  if (!etat.repli) return;
  clearInterval(etat.repli);
  etat.repli = null;
}

renduZones();

// SSE via fetch (et non EventSource) pour pouvoir envoyer bypass-tunnel-reminder.
let fluxArrete = false;
let fluxControleur = null;
let dernierMessage = Date.now();

// Si aucun message SSE n'arrive (relais qui bufferise), basculer en repli polling.
setInterval(() => {
  if (!fluxArrete && Date.now() - dernierMessage > 8000) demarrerRepli();
}, 4000);

async function demarrerFlux() {
  if (fluxArrete) return;
  fluxControleur = new AbortController();
  try {
    const reponse = await fetch(API_BASE + "/events", {
      cache: "no-store",
      headers: ENTETES_API,
      signal: fluxControleur.signal,
    });
    if (!reponse.ok || !reponse.body) throw new Error("flux " + reponse.status);
    connexion(true, "flux actif");
    const lecteur = reponse.body.getReader();
    const decodeur = new TextDecoder();
    let tampon = "";
    for (;;) {
      const { value, done } = await lecteur.read();
      if (done) break;
      tampon += decodeur.decode(value, { stream: true });
      let index;
      while ((index = tampon.indexOf("\n\n")) !== -1) {
        const bloc = tampon.slice(0, index);
        tampon = tampon.slice(index + 2);
        const donnees = bloc
          .split("\n")
          .filter((ligne) => ligne.startsWith("data:"))
          .map((ligne) => ligne.slice(5).trim())
          .join("\n");
        if (!donnees) continue;
        try {
          rendu(JSON.parse(donnees));
          dernierMessage = Date.now();
          arreterRepli();
          connexion(true, "flux actif");
        } catch (erreur) {
          connexion(false, "données invalides");
        }
      }
    }
  } catch (erreur) {
    if (erreur && erreur.name === "AbortError") return;
  }
  connexion(false, "flux interrompu — repli");
  demarrerRepli();
  if (!fluxArrete) setTimeout(demarrerFlux, 5000);
}

demarrerFlux();
