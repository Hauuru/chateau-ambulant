/* Rendu du Château — affichage des images pixel art générées par pixel_art.py. */

"use strict";

const RenduChateau = (() => {
  const LARGEUR = 800;
  const HAUTEUR = 500;
  const DUREE_DEPLACEMENT = 1700;
  const PERIODE_FRAME = 240;
  const TRACEE_ECHANGE = 120000;

  const SOURCES = {
    jour: "assets/pixel/fond_jour.png",
    nuit: "assets/pixel/fond_nuit.png",
  };
  const NOMS = ("Sen Calcifere Sophie Marco Hinn Totoro Shishigami Haku").split(" ");

  // L'aura d'un pixel porte seule l'état de l'agent.
  const COULEURS_ETAT = {
    "actif": "#8ba06d",
    "en action": "#e07b3e",
    "en tache": "#d4af37",
    "erreur": "#a94e2b",
    "au repos": "#8b8172",
    "hors service": "#443c35",
  };
  const AURA_DEFAUT = "#8b8172";

  const NUAGES = [
    { x: 558, y: 44, w: 58, h: 10, vitesse: 0.0040 },
    { x: 648, y: 88, w: 62, h: 11, vitesse: 0.0030 },
    { x: 582, y: 128, w: 54, h: 9, vitesse: 0.0050 },
    { x: 704, y: 34, w: 44, h: 8, vitesse: 0.0025 },
  ];
  const LAMPES = [
    { service: "Sen gateway", x: 139, y: 348 },
    { service: "Sen WS", x: 149, y: 348 },
    { service: "Calcifere API", x: 136, y: 238 },
    { service: "Sophie API", x: 82, y: 112 },
    { service: "Marco API", x: 264, y: 112 },
    { service: "Hinn API", x: 434, y: 112 },
    { service: "Totoro gateway", x: 580, y: 330 },
    { service: "Totoro WS", x: 588, y: 330 },
    { service: "Haku gateway", x: 506, y: 18 },
    { service: "LiteLLM", x: 300, y: 250 },
  ];
  const MACHINES = [
    { nom: "Sophie", x: 118, y: 158 },
    { nom: "Marco", x: 268, y: 158 },
    { nom: "Hinn", x: 418, y: 158 },
    { nom: "Calcifere", x: 186, y: 248 },
    { nom: "Sen", x: 210, y: 374 },
    { nom: "Totoro", x: 580, y: 366 },
    { nom: "Shishigami", x: 786, y: 366 },
  ];
  const JAMBES = [
    { x: 110, phase: 0 }, { x: 250, phase: 1 },
    { x: 390, phase: 0 }, { x: 510, phase: 1 },
  ];
  const LUCIOLES = [
    [570, 350], [602, 366], [770, 410], [792, 388],
    [612, 420], [756, 420], [580, 306], [780, 330],
  ];

  let toile = null;
  let contexte = null;
  let images = {};
  let chargements = 0;
  let total = 0;
  let actif = false;
  let reduit = false;
  let nuit = false;
  let animation = null;
  let agents = {};
  let donnees = { services: [], stats: {}, tasks: [], events: [], sillages: [] };

  function chargerImage(cle, src) {
    const image = new Image();
    image.onload = () => {
      images[cle] = image;
      chargements += 1;
      if (chargements === total) activer();
    };
    image.onerror = () => {
      actif = false;
      if (animation) cancelAnimationFrame(animation);
      animation = null;
      if (toile) toile.style.display = "none";
      const scene = document.getElementById("scene");
      if (scene) scene.classList.remove("rendu-canvas");
    };
    image.src = src;
  }

  function activer() {
    if (actif) return;
    actif = true;
    const scene = document.getElementById("scene");
    if (scene) scene.classList.add("rendu-canvas");
    if (reduit) dessiner(0);
    else animation = requestAnimationFrame(boucle);
  }

  function initialiser(canvas) {
    if (!canvas || typeof canvas.getContext !== "function") return false;
    contexte = canvas.getContext("2d");
    if (!contexte) return false;
    toile = canvas;
    toile.width = LARGEUR;
    toile.height = HAUTEUR;
    // Taille CSS exacte : aucun rééchantillonnage, affichage 1:1 des pixels.
    toile.style.width = `${LARGEUR}px`;
    toile.style.height = `${HAUTEUR}px`;
    contexte.imageSmoothingEnabled = false;
    reduit = Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    nuit = document.body.classList.contains("mode-nuit");

    total = Object.keys(SOURCES).length + NOMS.length;
    Object.entries(SOURCES).forEach(([cle, src]) => chargerImage(cle, src));
    NOMS.forEach((nom) => {
      chargerImage(nom.toLowerCase(), `assets/pixel/sprites/${nom.toLowerCase()}.png`);
    });
    return true;
  }

  function longueurs(points) {
    const segments = [];
    let somme = 0;
    for (let i = 1; i < points.length; i += 1) {
      const longueur = Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
      segments.push(longueur);
      somme += longueur;
    }
    return { segments, somme };
  }

  function pointSurChemin(points, proportion) {
    if (points.length === 1) return points[0];
    const { segments, somme } = longueurs(points);
    if (!somme) return points[points.length - 1];
    let restant = Math.max(0, Math.min(1, proportion)) * somme;
    for (let i = 0; i < segments.length; i += 1) {
      if (restant <= segments[i] || i === segments.length - 1) {
        const ratio = segments[i] ? Math.min(1, restant / segments[i]) : 1;
        return [
          points[i][0] + (points[i + 1][0] - points[i][0]) * ratio,
          points[i][1] + (points[i + 1][1] - points[i][1]) * ratio,
        ];
      }
      restant -= segments[i];
    }
    return points[points.length - 1];
  }

  function souplesse(x) {
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }

  function dessinerFond() {
    const image = images[nuit ? "nuit" : "jour"];
    if (image) contexte.drawImage(image, 0, 0, LARGEUR, HAUTEUR);
  }

  function dessinerNuages(t) {
    const c = contexte;
    const corps = nuit ? "#b89368" : "#b39c80";
    const clair = nuit ? "#d6dcea" : "#d9c7a8";
    const ombre = nuit ? "#8794a1" : "#8f7b64";
    const bleu = nuit ? "#3c6690" : "#86b3c4";
    const accent = nuit ? "#b89368" : "#b07948";
    NUAGES.forEach((nuage, index) => {
      const portee = 260 - nuage.w;
      const x = reduit ? nuage.x : 540 + ((t * nuage.vitesse + index * 37) % portee);
      const y = nuage.y;
      const w = nuage.w;
      const h = nuage.h;
      const petit = Math.round(w * 0.24);
      const grand = Math.round(w * 0.28);
      c.fillStyle = corps;
      c.fillRect(x, y + 4, w, h - 4);
      c.fillRect(x + Math.round(w * 0.10), y + 1, petit + 6, h - 2);
      c.fillRect(x + Math.round(w * 0.48), y, grand + 6, h - 3);
      c.fillStyle = clair;
      c.fillRect(x + 1, y + 3, w - 2, 1);
      c.fillRect(x + Math.round(w * 0.12), y + 1, Math.max(3, petit + 2), 1);
      c.fillRect(x + Math.round(w * 0.50), y, Math.max(4, grand + 2), 1);
      c.fillStyle = accent;
      c.fillRect(x + Math.round(w * 0.16), y + 2, Math.round(w * 0.22), 2);
      c.fillStyle = bleu;
      c.fillRect(x, y + h, w, 1);
      c.fillStyle = ombre;
      c.fillRect(x, y + h - 1, w, 1);
      c.fillRect(x + Math.round(w / 2), y + h - 3, Math.round(w / 2), 1);
    });
  }

  function dessinerFumee(t) {
    const c = contexte;
    const erreurs = Number(donnees.stats.errors_24h) || 0;
    const nombre = Math.min(5, 1 + Math.floor(erreurs / 3));
    const gris = nuit ? "#8794a1" : "#8b8172";
    const clair = nuit ? "#b89368" : "#8f7b64";
    const ombre = nuit ? "#3c6690" : "#6e5e4d";
    for (let i = 0; i < nombre; i += 1) {
      const phase = ((t / 1400 + i / nombre) % 1 + 1) % 1;
      const x = 508 + Math.round(Math.sin(phase * 5 + i) * 3);
      const y = 22 - Math.floor(phase * 26);
      const taille = 2 + (i % 2);
      c.globalAlpha = (1 - phase) * 0.8;
      c.fillStyle = ombre;
      c.fillRect(x - 1, y + 1, taille + 2, taille);
      c.fillStyle = gris;
      c.fillRect(x, y, taille, taille);
      c.fillStyle = clair;
      c.fillRect(x, y, taille, 1);
      if (i === 0 && !reduit && phase < 0.4) {
        c.fillStyle = "#e07b3e";
        c.fillRect(x + 1, y + taille + 1, 1, 1);
      }
    }
    c.globalAlpha = 1;
  }

  function dessinerLampes(t) {
    const c = contexte;
    const parLabel = new Map(donnees.services.map((service) => [String(service.label), service]));
    LAMPES.forEach((lampe, index) => {
      const service = parLabel.get(lampe.service);
      const allume = Boolean(service) && service.state === "UP";
      const latence = Number(service && service.latency_ms) || 0;
      const vitesse = 180 + Math.min(900, latence * 4);
      const clignotement = allume && !reduit
        ? (Math.sin(t / vitesse + index) > -0.4 ? 1 : 0.45)
        : 1;
      c.globalAlpha = allume ? clignotement : 0.35;
      c.fillStyle = allume ? "#d4af37" : (nuit ? "#43505c" : "#443c35");
      c.fillRect(lampe.x, lampe.y, 3, 3);
    });
    c.globalAlpha = 1;
  }

  function dessinerMachines(t) {
    const c = contexte;
    const cibles = new Set(
      donnees.tasks
        .filter((tache) => tache.state === "en cours")
        .map((tache) => String(tache.target || ""))
    );
    const servicesUp = Number(donnees.stats.services_up) || 0;
    const servicesTotal = Number(donnees.stats.services_total) || 1;
    const vitesse = 0.00035 + 0.00065 * (servicesUp / Math.max(1, servicesTotal));
    MACHINES.forEach((machine, index) => {
      if (!cibles.has(machine.nom) && machine.nom !== "Calcifere") return;
      const angle = reduit ? 0 : t * vitesse * (index % 2 ? -1 : 1);
      c.save();
      c.translate(machine.x, machine.y);
      c.rotate(angle);
      c.fillStyle = nuit ? "#8794a1" : "#8b8172";
      c.fillRect(-1, -8, 2, 16);
      c.fillRect(-8, -1, 16, 2);
      c.fillRect(-5, -1, 10, 2);
      c.fillRect(-1, -5, 2, 10);
      c.fillStyle = nuit ? "#3c6690" : "#6e5e4d";
      c.fillRect(-2, -8, 1, 2);
      c.fillRect(1, 6, 1, 2);
      c.fillRect(-8, -2, 2, 1);
      c.fillStyle = "#d4af37";
      c.fillRect(-2, -2, 4, 4);
      c.fillStyle = "#d9c7a8";
      c.fillRect(-1, -1, 1, 1);
      c.restore();
    });
  }

  function dessinerBraise(t) {
    const c = contexte;
    const servicesUp = Number(donnees.stats.services_up) || 0;
    const servicesTotal = Number(donnees.stats.services_total) || 1;
    const intensite = 0.5 + 0.5 * (servicesUp / Math.max(1, servicesTotal));
    const battement = reduit ? 0 : Math.round(Math.sin(t / 190) * 2);
    c.globalAlpha = 0.5 + 0.45 * intensite;
    // Reflet chaud sur la tôle voisine : la braise éclaire le métal, pas un disque plat.
    c.fillStyle = nuit ? "#8a5d45" : "#b07948";
    c.fillRect(283, 292 + battement, 4, 1);
    c.fillRect(306, 292 - battement, 5, 1);
    c.fillRect(288, 303, 14, 1);
    c.fillStyle = "#a94e2b";
    c.fillRect(288, 289 + battement, 16, 12);
    c.fillStyle = "#c25a2c";
    c.fillRect(291, 291 + battement, 11, 9);
    c.fillStyle = "#e07b3e";
    c.fillRect(294, 293 + battement, 5, 5);
    c.fillRect(290, 297 - battement, 3, 3);
    c.fillRect(305, 298 + battement, 3, 2);
    c.fillStyle = "#e8c85a";
    c.fillRect(295, 294 + battement, 2, 2);
    c.fillRect(291, 298 - battement, 1, 1);
    c.fillRect(306, 299 + battement, 1, 1);
    c.globalAlpha = 1;
  }

  function dessinerLucioles(t) {
    const c = contexte;
    const servicesUp = Number(donnees.stats.services_up) || 0;
    const servicesTotal = Number(donnees.stats.services_total) || 1;
    const nombre = Math.max(2, Math.min(8, Math.round(2 + 6 * servicesUp / Math.max(1, servicesTotal))));
    for (let i = 0; i < nombre; i += 1) {
      const point = LUCIOLES[i % LUCIOLES.length];
      const dx = reduit ? 0 : Math.round(Math.sin(t / 700 + i * 1.7) * 3);
      const dy = reduit ? 0 : Math.round(Math.cos(t / 900 + i * 2.3) * 3);
      c.globalAlpha = reduit ? 0.9 : 0.35 + 0.65 * Math.abs(Math.sin(t / 500 + i));
      c.fillStyle = i % 3 === 0 ? (nuit ? "#7fa8c2" : "#86b3c4") : "#d4af37";
      c.fillRect(point[0] + dx, point[1] + dy, 2, 2);
      c.fillStyle = nuit ? "#d6dcea" : "#d9c7a8";
      c.fillRect(point[0] + dx, point[1] + dy, 1, 1);
    }
    c.globalAlpha = 1;
  }

  function dessinerDrapeau(t) {
    const c = contexte;
    const phase = reduit ? 0 : Math.sin(t / 260) * 2;
    const haut = 18 + Math.round(phase);
    const bas = 14 - Math.round(phase);
    c.fillStyle = "#a94e2b";
    c.fillRect(63, 32, haut, 3);
    c.fillRect(63, 40, bas, 3);
    c.fillStyle = "#7a4830";
    c.fillRect(63, 34, haut, 1);
    c.fillRect(63, 42, bas, 1);
    c.fillStyle = "#e07b3e";
    c.fillRect(64, 32, Math.max(2, haut - 4), 1);
    c.fillRect(64, 40, Math.max(2, bas - 4), 1);
    c.fillStyle = "#d4af37";
    c.fillRect(69, 35, 3, 3);
  }

  // Les segments inférieurs des jambes avancent en deux phases alternées.
  function dessinerJambes(t) {
    const c = contexte;
    const fer = nuit ? "#5e6a78" : "#6e5e4d";
    const clair = nuit ? "#8794a1" : "#8f7b64";
    const ombre = nuit ? "#1f332c" : "#1b2b28";
    const cycle = reduit ? 0 : (t % 1200) / 1200;
    JAMBES.forEach((jambe) => {
      const avance = jambe.phase ? cycle : (cycle + 0.5) % 1;
      const balancement = reduit ? 0 : Math.round(Math.sin(avance * Math.PI * 2) * 3);
      const leve = reduit ? 0 : Math.max(0, Math.round(Math.sin(avance * Math.PI * 2) * 2));
      const x = jambe.x + balancement;
      c.fillStyle = ombre;
      c.fillRect(x - 14, 490, 30, 3);
      c.fillStyle = fer;
      c.fillRect(x - 5, 444, 10, 44 - leve);
      c.fillStyle = clair;
      c.fillRect(x - 4, 444, 2, 42 - leve);
      c.fillStyle = "#b07948";
      c.fillRect(x - 3, 446, 2, 2);
      c.fillRect(x - 3, 462 - leve, 6, 1);
      c.fillStyle = "#12100e";
      c.fillRect(x - 3, 470 - leve, 6, 2);
      c.fillStyle = fer;
      c.fillRect(x - 10, 488 - leve, 20, 4);
      c.fillStyle = clair;
      c.fillRect(x - 8, 488 - leve, 16, 1);
      c.fillStyle = "#b07948";
      c.fillRect(x - 10, 491 - leve, 20, 1);
    });
  }

  // Trace visible des handoffs récents : le fil relie les deux agents concernés.
  function dessinerSillages(t) {
    const c = contexte;
    donnees.sillages.forEach((tache, index) => {
      const source = agents[tache.agent];
      const cible = agents[tache.target];
      if (!source || !cible || !source.position || !cible.position) return;
      const a = source.position;
      const b = cible.position;
      const couleur = tache.state === "erreur" ? "#a94e2b" : "#d4af37";
      c.save();
      c.strokeStyle = couleur;
      c.lineWidth = 1;
      c.globalAlpha = 0.35;
      c.setLineDash([2, 4]);
      c.beginPath();
      c.moveTo(a[0] + 0.5, a[1] - 16.5);
      c.lineTo(b[0] + 0.5, b[1] - 16.5);
      c.stroke();
      c.setLineDash([]);
      const phase = reduit ? 0.5 : ((t / 2200 + index * 0.37) % 1 + 1) % 1;
      const x = Math.round(a[0] + (b[0] - a[0]) * phase);
      const y = Math.round(a[1] - 16 + (b[1] - a[1]) * phase);
      c.globalAlpha = reduit ? 0.8 : 0.5 + 0.5 * Math.abs(Math.sin(t / 320 + index));
      c.fillStyle = couleur;
      c.fillRect(x, y, 2, 2);
      c.fillRect(x - 2, y - 2, 1, 1);
      c.fillRect(x + 3, y + 3, 1, 1);
      c.fillStyle = "#d9c7a8";
      c.fillRect(x, y, 1, 1);
      c.restore();
    });
  }

  // Sillage discret sous le ruban de Haku, sans déplacer le sprite contrôlé.
  function dessinerSillageHaku(t) {
    const haku = agents.Haku;
    if (!haku || !haku.position) return;
    const c = contexte;
    const x = haku.position[0];
    const y = haku.position[1] - 22;
    c.fillStyle = nuit ? "#3c6690" : "#86b3c4";
    for (let i = 0; i < 5; i += 1) {
      const decalage = reduit ? 0 : Math.round(Math.sin(t / 240 + i * 0.8));
      c.globalAlpha = 0.5 - i * 0.08;
      c.fillRect(x - 18 - i * 12, y + 2 + decalage, 6, 1);
    }
    c.globalAlpha = 1;
  }

  function dessinerAgents(t) {
    const liste = Object.values(agents).filter((agent) => agent.points).sort((a, b) => a.z - b.z);
    liste.forEach((agent) => {
      const progression = reduit ? 1 : souplesse(Math.min(1, (t - agent.t0) / DUREE_DEPLACEMENT));
      const point = pointSurChemin(agent.points, progression);
      const image = images[agent.nom.toLowerCase()];
      if (!image) return;
      const enMouvement = progression < 1;
      const agite = agent.etat === "en tache" || agent.etat === "en action";
      const frame = !reduit && (enMouvement || agite) ? Math.floor(t / PERIODE_FRAME) % 2 : 0;
      const c = contexte;
      const alphaBase = agent.etat === "hors service" ? 0.45 : 1;
      const grandDragon = agent.nom === "Haku";
      const largeurSprite = grandDragon ? 192 : 48;
      const sourceX = grandDragon ? 192 : 48;
      c.save();
      c.globalAlpha = alphaBase;
      // Le point cible est le bas de l'étiquette ; la source est affichée à 1:1.
      c.translate(point[0], point[1] - 22 + (agent.etat === "erreur" && !reduit ? Math.sin(t / 45) * 2 : 0));
      if (agite && !reduit) c.translate(0, Math.sin(t / 150 + agent.nom.length) * 2);
      c.translate(-largeurSprite / 2, -64);
      c.shadowColor = "rgba(27, 26, 24, 0.65)";
      c.shadowBlur = 4;
      c.shadowOffsetY = 2;
      c.drawImage(image, frame * sourceX, 0, sourceX, 64, 0, 0, largeurSprite, 64);
      c.shadowColor = "transparent";
      c.shadowBlur = 0;
      c.shadowOffsetY = 0;
      const vif = agent.etat === "actif" || agent.etat === "en action"
        || agent.etat === "en tache" || agent.etat === "erreur";
      const pulsation = vif && !reduit
        ? 0.7 + 0.3 * (0.5 + 0.5 * Math.sin(t / 360 + agent.nom.length))
        : 0.9;
      c.globalAlpha = alphaBase * pulsation;
      c.strokeStyle = COULEURS_ETAT[agent.etat] || AURA_DEFAUT;
      c.lineWidth = 1;
      c.strokeRect(0.5, 0.5, largeurSprite - 1, 63);
      c.restore();
      agent.position = point;
    });
  }

  function dessiner(t) {
    if (!actif || !contexte) return;
    contexte.imageSmoothingEnabled = false;
    contexte.clearRect(0, 0, LARGEUR, HAUTEUR);
    dessinerFond();
    dessinerJambes(t);
    dessinerNuages(t);
    dessinerFumee(t);
    dessinerLampes(t);
    dessinerMachines(t);
    dessinerBraise(t);
    dessinerLucioles(t);
    dessinerDrapeau(t);
    dessinerSillages(t);
    dessinerSillageHaku(t);
    dessinerAgents(t);
  }

  function boucle(t) {
    dessiner(t);
    animation = requestAnimationFrame(boucle);
  }

  function definirModeNuit(etatNuit) {
    nuit = Boolean(etatNuit);
    if (reduit) dessiner(0);
  }

  function definirDonnees(snapshot) {
    if (!snapshot || typeof snapshot !== "object") return;
    const tasks = Array.isArray(snapshot.tasks) ? snapshot.tasks : [];
    const maintenant = Date.now();
    const sillages = tasks.filter((tache) => {
      const horodatage = Date.parse(tache.ended_ts || tache.started_ts || tache.ts || "");
      return Number.isFinite(horodatage) && maintenant - horodatage <= TRACEE_ECHANGE;
    }).slice(0, 2);
    donnees = {
      services: Array.isArray(snapshot.services) ? snapshot.services : [],
      stats: snapshot.stats || {},
      tasks,
      events: Array.isArray(snapshot.events) ? snapshot.events : [],
      sillages,
    };
    if (reduit) dessiner(0);
  }

  function definirCible(nom, points, etat, z) {
    if (!Array.isArray(points) || !points.length) return;
    const final = points[points.length - 1];
    const precedent = agents[nom];
    if (precedent && JSON.stringify(precedent.final) === JSON.stringify(final)) {
      precedent.etat = etat;
      precedent.z = z;
      if (reduit) dessiner(0);
      return;
    }
    const depart = precedent && precedent.position ? precedent.position : points[0];
    agents[nom] = {
      nom,
      points: [depart, ...points.slice(1)],
      final,
      etat,
      z,
      position: depart,
      t0: typeof performance !== "undefined" ? performance.now() : Date.now(),
    };
    if (reduit) dessiner(0);
  }

  return { initialiser, definirModeNuit, definirDonnees, definirCible };
})();
