
const STATUS = [
  { id: "todo", label: "À prospecter", color: "#e99a24" },
  { id: "waiting", label: "Contacté – attente retour", color: "#2688c7" },
  { id: "visited", label: "Déjà visité", color: "#8058c8" },
  { id: "no", label: "Pas intéressé", color: "#d84b45" },
  { id: "validated", label: "Validé", color: "#269b69" }
];

const $ = id => document.getElementById(id);

let sites = loadSites();
let markers = new Map();
let activeId = null;
let searchCenter = null;
let searchRadiusKm = null;

const map = L.map("map").setView([43.65, 1.3], 10);

L.tileLayer(
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
  {
    maxZoom: 19,
    attribution: 'Tiles &copy; Esri &mdash; Sources: Esri, HERE, Garmin, OpenStreetMap contributors, and the GIS user community'
  }
).addTo(map);

const markerLayer = L.layerGroup().addTo(map);
const radiusLayer = L.layerGroup().addTo(map);


// --------------------------------------------------
// STOCKAGE
// --------------------------------------------------

function loadSites() {
  try {
    return JSON.parse(localStorage.getItem("prospectnow_sites") || "[]");
  } catch {
    return [];
  }
}

function save() {
  localStorage.setItem("prospectnow_sites", JSON.stringify(sites));
}

function status(id) {
  return STATUS.find(s => s.id === id) || STATUS[0];
}

function esc(s = "") {
  return String(s).replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

function addressFromTags(t) {
  let parts = [
    t["addr:housenumber"],
    t["addr:street"],
    t["addr:postcode"],
    t["addr:city"]
  ].filter(Boolean);

  return parts.join(" ") ||
    [
      t["addr:place"],
      t["addr:postcode"],
      t["addr:city"]
    ].filter(Boolean).join(" ");
}

function normalizeSite(raw) {
  return {
    id: raw.id || crypto.randomUUID(),
    name: raw.name || "Site industriel sans nom",
    address: raw.address || "",
    phone: raw.phone || "",
    email: raw.email || "",
    website: raw.website || "",
    status: raw.status || "todo",
    notes: raw.notes || "",
    lat: Number(raw.lat),
    lon: Number(raw.lon),
    source: raw.source || "manual"
  };
}


// --------------------------------------------------
// CALCUL DE DISTANCE GÉOGRAPHIQUE
// --------------------------------------------------

function distanceMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = value => value * Math.PI / 180;

  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) *
    Math.cos(toRad(lat2)) *
    Math.sin(dLon / 2) ** 2;

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
}

function isInsideSearchRadius(site) {
  if (!searchCenter || searchRadiusKm === null) {
    return true;
  }

  if (!Number.isFinite(site.lat) || !Number.isFinite(site.lon)) {
    return false;
  }

  const distance = distanceMeters(
    searchCenter.lat,
    searchCenter.lon,
    site.lat,
    site.lon
  );

  return distance <= searchRadiusKm * 1000;
}

function getVisibleSites() {
  // Aucune recherche lancée : ne rien afficher
  if (!searchCenter || searchRadiusKm === null) {
    return [];
  }

  // Après une recherche : afficher uniquement les sites dans le rayon
  return sites.filter(isInsideSearchRadius);
}


// --------------------------------------------------
// CARTE ET MARQUEURS
// --------------------------------------------------

function createPin(s) {
  let c = status(s.status).color;

  return L.divIcon({
    className: "",
    html: `<div class="pin" style="--pin:${c}"><div class="pin-inner"></div></div>`,
    iconSize: [22, 22],
    iconAnchor: [11, 22],
    popupAnchor: [0, -20]
  });
}

function wazeUrl(s) {
  return `https://waze.com/ul?ll=${encodeURIComponent(s.lat + "," + s.lon)}&navigate=yes`;
}
function phoneUrl(s) {
  const tel = String(s.phone || "")
    .replace(/[^\d+]/g, "")
    .replace(/(?!^)\+/g, "");

  return /\d/.test(tel) ? `tel:${tel}` : "";
}

function popupHtml(s) {
  return `
    <div class="popup-title">${esc(s.name)}</div>

    <div class="popup-address">
      ${esc(s.category || "Site professionnel")} ·
      ${esc(s.address || "Adresse non renseignée")}
    </div>

    <a class="popup-action" href="${wazeUrl(s)}" target="_blank" rel="noopener">
      Itinéraire Waze
    </a>

    ${phoneUrl(s) ? `
      <a class="popup-action" href="${esc(phoneUrl(s))}">
        Appeler ${esc(s.phone)}
      </a>
    ` : ""}

    <button class="popup-action" data-edit="${esc(s.id)}">
      Modifier la fiche
    </button>

    <select class="popup-select" data-status="${esc(s.id)}">
      ${STATUS.map(x => `
        <option value="${x.id}" ${x.id === s.status ? "selected" : ""}>
          ${esc(x.label)}
        </option>
      `).join("")}
    </select>
  `;
}


function updateRadiusCircle() {
  radiusLayer.clearLayers();

  if (!searchCenter || searchRadiusKm === null) {
    return null;
  }

  const circle = L.circle(
    [searchCenter.lat, searchCenter.lon],
    {
      radius: searchRadiusKm * 1000,
      color: "#2688c7",
      weight: 2,
      opacity: 0.9,
      fillColor: "#2688c7",
      fillOpacity: 0.06
    }
  ).addTo(radiusLayer);

  return circle;
}

function render() {
  markerLayer.clearLayers();
  markers.clear();

  const visibleSites = getVisibleSites();

  visibleSites.forEach(s => {
    if (!Number.isFinite(s.lat) || !Number.isFinite(s.lon)) {
      return;
    }

    let m = L.marker(
      [s.lat, s.lon],
      { icon: createPin(s) }
    ).addTo(markerLayer);

    m.bindPopup(popupHtml(s));

    markers.set(s.id, m);

    m.on("click", () => {
      activeId = s.id;
      renderList();
    });
  });

  renderList();
  renderLegend();
}


// --------------------------------------------------
// LISTE ET FILTRE DE STATUT
// --------------------------------------------------

function renderLegend() {
  const selectedStatus = $("statusFilter").value || "all";

  $("statusLegend").innerHTML = STATUS.map(s => `
    <span>
      <i class="dot" style="background:${s.color}"></i>
      ${esc(s.label)}
    </span>
  `).join("");

  $("statusFilter").innerHTML =
    '<option value="all">Tous les statuts</option>' +
    STATUS.map(s => `
      <option value="${s.id}">${esc(s.label)}</option>
    `).join("");

  $("statusFilter").value = selectedStatus;
}

function renderList() {
  let filter = $("statusFilter").value || "all";

  let shown = getVisibleSites().filter(s =>
    filter === "all" || s.status === filter
  );

  const totalVisible = getVisibleSites().length;

  $("resultCount").textContent =
    `${shown.length} site${shown.length > 1 ? "s" : ""} affiché${shown.length > 1 ? "s" : ""} · ${totalVisible} dans la zone · ${sites.length} enregistré${sites.length > 1 ? "s" : ""}`;

  if (!shown.length) {
    $("siteList").innerHTML =
      '<div class="empty">Aucun site dans cette sélection.</div>';
    return;
  }

  $("siteList").innerHTML = shown.map(s => `
    <div class="site-card ${activeId === s.id ? "active" : ""}"
         data-card="${esc(s.id)}">
      <i class="dot" style="background:${status(s.status).color}"></i>
      <div class="site-info">
        <strong>${esc(s.name)}</strong>
        <small>
          ${esc(s.category || "Site professionnel")} ·
          ${esc(s.address || "Adresse non renseignée")}
        </small>
        <span class="mini-status">
          ${esc(status(s.status).label)}
        </span>
      </div>
    </div>
  `).join("");
}


// --------------------------------------------------
// SÉLECTION D'UN PROSPECT
// --------------------------------------------------

function selectSite(id, zoom = true) {
  let s = sites.find(x => x.id === id);

  if (!s) return;

  activeId = id;
  renderList();

  if (zoom) {
    map.setView([s.lat, s.lon], 15);

    let m = markers.get(id);

    if (m) {
      m.openPopup();
    }
  }
}


// --------------------------------------------------
// FICHE PROSPECT
// --------------------------------------------------

function openEditor(s = null) {
  activeId = s?.id || null;

  $("dialogHeading").textContent =
    s ? "Modifier le site" : "Ajouter un site";

  $("siteId").value = s?.id || "";
  $("siteName").value = s?.name || "";
  $("siteAddress").value = s?.address || "";
  $("sitePhone").value = s?.phone || "";
  $("siteEmail").value = s?.email || "";
  $("siteWebsite").value = s?.website || "";

  $("siteStatus").innerHTML = STATUS.map(x => `
    <option value="${x.id}"
      ${x.id === (s?.status || "todo") ? "selected" : ""}>
      ${esc(x.label)}
    </option>
  `).join("");

  $("siteNotes").value = s?.notes || "";

  $("siteLat").value = s?.lat ?? searchCenter?.lat ?? "";
  $("siteLon").value = s?.lon ?? searchCenter?.lon ?? "";

  $("deleteBtn").style.display = s ? "inline-block" : "none";
  $("wazeBtn").disabled = !s;

  $("siteDialog").showModal();
}

function saveForm(e) {
  e.preventDefault();

  let id = $("siteId").value;

  let obj = normalizeSite({
    id: id || crypto.randomUUID(),
    name: $("siteName").value.trim(),
    address: $("siteAddress").value.trim(),
    phone: $("sitePhone").value.trim(),
    email: $("siteEmail").value.trim(),
    website: $("siteWebsite").value.trim(),
    status: $("siteStatus").value,
    notes: $("siteNotes").value.trim(),
    lat: $("siteLat").value,
    lon: $("siteLon").value,
    source: "manual"
  });

  if (
    !obj.name ||
    !Number.isFinite(obj.lat) ||
    !Number.isFinite(obj.lon)
  ) {
    alert("Nom, latitude et longitude sont nécessaires.");
    return;
  }

  let idx = sites.findIndex(s => s.id === id);

  if (idx >= 0) {
    sites[idx] = obj;
  } else {
    sites.push(obj);
  }

  save();

  $("siteDialog").close();

  render();
  selectSite(obj.id);
}


// --------------------------------------------------
// GÉOCODAGE DE LA COMMUNE
// --------------------------------------------------

async function geocode(q) {
  let url =
    "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=fr&q=" +
    encodeURIComponent(q);

  let r = await fetch(url);

  if (!r.ok) {
    throw Error("Le service de géocodage est indisponible.");
  }

  let data = await r.json();

  if (!data.length) {
    throw Error(
      "Commune introuvable. Essaie avec le département ou « France »."
    );
  }

  return {
    lat: +data[0].lat,
    lon: +data[0].lon,
    label: data[0].display_name
  };
}



// --------------------------------------------------
// RECHERCHE OVERPASS
// --------------------------------------------------

async function findIndustrial(lat, lon, km) {
  const radius = Math.round(km * 1000);

 
const query = `
  [out:json][timeout:40];
  (
    // INDUSTRIE ET PRODUCTION
    nwr(around:${radius},${lat},${lon})["landuse"~"^(industrial|depot)$"];
    nwr(around:${radius},${lat},${lon})["industrial"];
    nwr(around:${radius},${lat},${lon})["man_made"="works"];
    nwr(around:${radius},${lat},${lon})["building"~"^(industrial|warehouse)$"];

    // LOGISTIQUE ET TRANSPORT
    nwr(around:${radius},${lat},${lon})["office"~"^(logistics|transport)$"];
    nwr(around:${radius},${lat},${lon})["warehouse"];
    nwr(around:${radius},${lat},${lon})["industrial"="warehouse"];

    // COMMERCE ET FOURNITURES B2B
    nwr(around:${radius},${lat},${lon})["shop"~"^(mall|car|truck|trade|wholesale|machinery|tool_hire)$"];

    // SERVICES TECHNIQUES ET MAINTENANCE
    nwr(around:${radius},${lat},${lon})["craft"~"^(hvac|electrician|industrial|cleaning|plumber)$"];

    // LOCATION DE MATÉRIEL
    nwr(around:${radius},${lat},${lon})["amenity"="vehicle_rental"];

  );
  out center tags;
`;


const endpoints = [
  "https://ovp.dresel.systems/api/interpreter",
   "https://overpass-api.de/api/interpreter",
   "https://overpass.private.coffee/api/interpreter"
];

  let errors = [];

  for (const ep of endpoints) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45000);

    try {
      console.log("ProspectNow : tentative Overpass", ep);

      const response = await fetch(ep, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body: "data=" + encodeURIComponent(query),
        signal: controller.signal
      });

      if (!response.ok) {
        throw new Error("HTTP " + response.status);
      }

      const data = await response.json();

      if (!data || !Array.isArray(data.elements)) {
        throw new Error("Réponse Overpass invalide");
      }

      console.log(
        "ProspectNow : réponse Overpass reçue :",
        data.elements.length,
        "éléments"
      );

      return data;

    } catch (e) {
      const message = e.name === "AbortError"
        ? "Délai dépassé (45 secondes)"
        : e.message || "Erreur inconnue";

      console.error(
        "ProspectNow : échec du serveur",
        ep,
        message
      );

      errors.push(ep + " : " + message);

    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error(
    "Échec des serveurs Overpass :\n" + errors.join("\n")
  );
}

// --------------------------------------------------
// CLASSIFICATION DES ÉTABLISSEMENTS
// --------------------------------------------------

function classifySite(t) {
  if (t.shop === "mall") {
    return "Centre commercial";
  }

  if (t.shop === "car") {
    return "Concession / vente automobile";
  }

  if (t.shop === "car_repair") {
    return "Garage / réparation automobile";
  }

  if (t.shop === "truck") {
    return "Véhicules industriels";
  }

  if (
    t.office === "logistics" ||
    t.warehouse ||
    t.landuse === "depot" ||
    t.building === "warehouse" ||
    t.industrial === "warehouse"
  ) {
    return "Logistique / entrepôt";
  }

  if (
    t.landuse === "industrial" ||
    t.industrial ||
    t.man_made === "works" ||
    t.building === "industrial"
  ) {
    return "Site industriel";
  }

  return "Établissement professionnel";
}


// --------------------------------------------------
// CONVERSION DES RÉSULTATS OVERPASS
// --------------------------------------------------

function convertOverpass(data) {
  let found = [];

  for (let el of data.elements || []) {
    let t = el.tags || {};

    let lat = el.lat ?? el.center?.lat;
    let lon = el.lon ?? el.center?.lon;

    if (lat == null || lon == null) {
      continue;
    }

    let name = t.name || t["name:fr"] || t.operator;

    // Exclusion des établissements sans nom
    if (!name) {
      continue;
    }

    let addr = addressFromTags(t);

    let s = normalizeSite({
      id: "osm-" + el.type + "-" + el.id,
      name,
      address: addr,
      phone: t.phone || t["contact:phone"],
      email: t.email || t["contact:email"],
      website: t.website || t["contact:website"],
      status: "todo",
      lat,
      lon,
      source: "osm"
    });

    s.category = classifySite(t);

    found.push(s);
  }

  // Suppression des doublons ayant le même nom et les mêmes coordonnées
  let unique = new Map();

  found.forEach(s => {
    let key = (
      s.name + "|" +
      s.lat.toFixed(5) + "|" +
      s.lon.toFixed(5)
    ).toLowerCase();

    if (!unique.has(key)) {
      unique.set(key, s);
    }
  });

  return [...unique.values()];
}


// --------------------------------------------------
// RECHERCHE PRINCIPALE
// --------------------------------------------------

$("searchForm").addEventListener("submit", async e => {
  e.preventDefault();

  let city = $("cityInput").value.trim();
  let km = Number($("radiusInput").value);

  if (!city || km < 1 || km > 100) {
    alert("Saisis une commune et un rayon entre 1 et 100 km.");
    return;
  }

  let btn = $("searchBtn");

  btn.disabled = true;
  btn.textContent = "Recherche en cours…";

  $("mapNotice").textContent = "Géocodage de la commune…";

  try {

 // 1. Géocodage
let center = await geocode(city);

// Activation immédiate de la zone
searchCenter = center;
searchRadiusKm = km;

// Dessine le cercle bleu existant
updateRadiusCircle();

// Centrage de la carte sur la commune
map.setView(
  [center.lat, center.lon],
  km <= 5 ? 13 : km <= 10 ? 12 : 11
);

// Affichage des prospects déjà enregistrés dans cette zone
render();

$("mapNotice").textContent =
  "Recherche des sites industriels dans le rayon…";

// 2. Recherche Overpass
let data = await findIndustrial(center.lat, center.lon, km);

console.log("DIAGNOSTIC - Commune :", city);
console.log("DIAGNOSTIC - Centre :", center);
console.log("DIAGNOSTIC - Rayon :", km, "km");
console.log("DIAGNOSTIC - Résultats Overpass :", data.elements?.length);

// 3. Conversion des résultats
let fresh = convertOverpass(data);

console.log("DIAGNOSTIC - Après conversion :", fresh.length);

// 4. Filtrage STRICT par distance réelle
let inRadius = fresh.filter(s => {
  const distance = distanceMeters(
    center.lat,
    center.lon,
    s.lat,
    s.lon
  );

  return distance <= km * 1000;
});

console.log("DIAGNOSTIC - Après filtrage :", inRadius.length);

console.table(fresh.slice(0, 10).map(s => ({
  nom: s.name,
  latitude: s.lat,
  longitude: s.lon,
  distance_km: (
    distanceMeters(center.lat, center.lon, s.lat, s.lon) / 1000
  ).toFixed(2)
})));

    // 5. Ajout des nouveaux prospects sans effacer les anciens
    let existing = new Set(sites.map(s => s.id));
    let added = 0;

    inRadius.forEach(s => {
      if (!existing.has(s.id)) {
        sites.push(s);
        existing.add(s.id);
        added++;
      }
    });

    save();

    // 8. Affichage uniquement des sites dans la zone
    render();

    $("mapNotice").textContent =
      `${inRadius.length} site(s) trouvé(s) dans un rayon de ${km} km autour de ${city}. ` +
      `${added} nouveau(x) ajouté(s).`;

  } catch (err) {
    console.error("Erreur ProspectNow :", err);
    $("mapNotice").textContent = err.message;
    alert(err.message);

  } finally {
    btn.disabled = false;
    btn.textContent = "Rechercher les sites";
  }
});


// --------------------------------------------------
// INTERACTIONS AVEC LA LISTE
// --------------------------------------------------

$("siteList").addEventListener("click", e => {
  let card = e.target.closest("[data-card]");

  if (card) {
    selectSite(card.dataset.card);
  }
});

$("statusFilter").addEventListener("change", renderList);


// --------------------------------------------------
// AJOUT ET MODIFICATION
// --------------------------------------------------

$("addBtn").addEventListener("click", () => openEditor());

$("siteForm").addEventListener("submit", saveForm);

$("closeDialog").addEventListener("click", () => {
  $("siteDialog").close();
});


// --------------------------------------------------
// SUPPRESSION
// --------------------------------------------------

$("deleteBtn").addEventListener("click", () => {
  let id = $("siteId").value;

  if (!id) return;

  if (confirm("Supprimer cette fiche ?")) {
    sites = sites.filter(s => s.id !== id);

    save();

    $("siteDialog").close();

    render();
  }
});


// --------------------------------------------------
// WAZE
// --------------------------------------------------

$("wazeBtn").addEventListener("click", () => {
  let id = $("siteId").value;
  let s = sites.find(x => x.id === id);

  if (s) {
    window.open(wazeUrl(s), "_blank", "noopener");
  }
});


// --------------------------------------------------
// EXPORT CSV
// --------------------------------------------------

$("exportBtn").addEventListener("click", () => {
  let headers = [
    "Nom",
    "Adresse",
    "Téléphone",
    "E-mail",
    "Site web",
    "Statut",
    "Notes",
    "Latitude",
    "Longitude"
  ];

  // Export de tous les prospects enregistrés,
  // y compris ceux qui sont hors de la zone actuelle.
  let rows = sites.map(s => [
    s.name,
    s.address,
    s.phone,
    s.email,
    s.website,
    status(s.status).label,
    s.notes,
    s.lat,
    s.lon
  ]);

  let csv = [headers, ...rows]
    .map(row =>
      row.map(v =>
        '"' + String(v ?? "").replace(/"/g, '""') + '"'
      ).join(";")
    )
    .join("\r\n");

  let blob = new Blob(
    ["\ufeff" + csv],
    { type: "text/csv;charset=utf-8" }
  );

  let url = URL.createObjectURL(blob);
  let a = document.createElement("a");

  a.href = url;
  a.download = "ProspectNow-prospects.csv";
  a.click();

  URL.revokeObjectURL(url);
});


// --------------------------------------------------
// GESTION DES POPUPS
// --------------------------------------------------

map.on("popupopen", e => {
  let el = e.popup.getElement();

  el.querySelectorAll("[data-edit]").forEach(b => {
    b.addEventListener("click", () => {
      openEditor(
        sites.find(s => s.id === b.dataset.edit)
      );
    });
  });

  el.querySelectorAll("[data-status]").forEach(sel => {
    sel.addEventListener("change", () => {
      let s = sites.find(x => x.id === sel.dataset.status);

      if (s) {
        s.status = sel.value;

        save();
        render();

        selectSite(s.id, false);

        markers.get(s.id)?.openPopup();
      }
    });
  });
});


// --------------------------------------------------
// INITIALISATION
// --------------------------------------------------

render();

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
