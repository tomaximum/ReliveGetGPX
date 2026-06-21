document.addEventListener('DOMContentLoaded', () => {
  setupTabs();
  setupParser();
  generateBookmarklet();
});

function setupTabs() {
  const tabs = document.querySelectorAll('.tab-btn');
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
      
      tab.classList.add('active');
      const contentId = tab.getAttribute('data-tab');
      document.getElementById(contentId).classList.add('active');
    });
  });
}

function setupParser() {
  const parseBtn = document.getElementById('parse-btn');
  const htmlInput = document.getElementById('html-input');
  const statusBox = document.getElementById('status-box');

  parseBtn.addEventListener('click', () => {
    const rawHtml = htmlInput.value.trim();
    if (!rawHtml) {
      showStatus('Veuillez coller le code source de la page.', 'error');
      return;
    }

    if (rawHtml.startsWith('http://') || rawHtml.startsWith('https://')) {
      showStatus('Erreur : Vous avez collé le lien (URL) de la page. Pour que l\'extraction fonctionne, vous devez coller le CODE SOURCE HTML de la page (ouvrez la page, faites Clic Droit -> "Afficher le code source de la page", copiez tout le texte et collez-le ici).', 'error');
      return;
    }

    try {
      showStatus('Analyse en cours...', 'success');
      const result = extractGPXFromHTML(rawHtml);
      if (result && result.coords.length > 0) {
        downloadGPX(result.title, result.coords);
        showStatus(`Succès ! Tracé GPX généré avec ${result.coords.length} points. Téléchargement démarré.`, 'success');
      } else {
        showStatus('Aucun tracé GPS n\'a été trouvé dans le code fourni. Assurez-vous d\'être connecté pour charger la carte avant de copier le code source.', 'error');
      }
    } catch (e) {
      console.error(e);
      showStatus(`Erreur lors de l'extraction : ${e.message}`, 'error');
    }
  });
}

function showStatus(msg, type) {
  const statusBox = document.getElementById('status-box');
  statusBox.className = `status-box ${type}`;
  statusBox.textContent = msg;
}

/**
 * Parses coordinates from the HTML source.
 * Looks for Leaflet coordinate arrays or NextJS data components.
 */
function extractGPXFromHTML(html) {
  // Try to find the activity title from metadata
  let title = "Activite_GPX";
  const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
  if (titleMatch && titleMatch[1]) {
    title = titleMatch[1].replace(/\s*\|\s*[^|]+$/i, '').trim().replace(/[^a-zA-Z0-9À-ÿ\s_-]/g, '').replace(/\s+/g, '_');
  }

  // 1. Check for arrays of [lat, lng]
  // Standard latitude/longitude pattern: [xx.xxxxxx, yy.yyyyyy]
  // We search for float arrays: [-?dd.ddddd, -?d.ddddd]
  const coordRegex = /\[\s*(-?\d+\.\d{3,8})\s*,\s*(-?\d+\.\d{3,8})\s*\]/g;
  let matches = [];
  let match;
  
  // Find all coordinates in the HTML
  while ((match = coordRegex.exec(html)) !== null) {
    const lat = parseFloat(match[1]);
    const lng = parseFloat(match[2]);
    matches.push({ lat, lng });
  }

  if (matches.length === 0) {
    return null;
  }

  // Group coordinates to find the main track
  // Filter out duplicate consecutive points and short sequences
  const tracks = [];
  let currentTrack = [];
  
  for (let i = 0; i < matches.length; i++) {
    const pt = matches[i];
    
    // Ignore obviously invalid coordinates (e.g. out of boundaries for typical GPS tracks)
    if (Math.abs(pt.lat) > 90 || Math.abs(pt.lng) > 180) continue;
    
    if (currentTrack.length === 0) {
      currentTrack.push(pt);
    } else {
      const lastPt = currentTrack[currentTrack.length - 1];
      // If the coordinate distance is huge, it is probably a different data section
      const latDiff = Math.abs(pt.lat - lastPt.lat);
      const lngDiff = Math.abs(pt.lng - lastPt.lng);
      
      if (latDiff < 0.2 && lngDiff < 0.2) {
        // Prevent adding exactly identical consecutive coordinates
        if (latDiff > 0.000001 || lngDiff > 0.000001) {
          currentTrack.push(pt);
        }
      } else {
        if (currentTrack.length >= 10) {
          tracks.push(currentTrack);
        }
        currentTrack = [pt];
      }
    }
  }
  if (currentTrack.length >= 10) {
    tracks.push(currentTrack);
  }

  // Pick the longest track (which represents the GPS route)
  if (tracks.length === 0) return null;
  
  tracks.sort((a, b) => b.length - a.length);
  const bestTrack = tracks[0];

  return {
    title: title,
    coords: bestTrack
  };
}

/**
 * Formats coordinates into standard GPX format and triggers browser download.
 */
function downloadGPX(filename, coords) {
  let gpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="GPX Extractor" xmlns="http://www.topografix.com/GPX/1/1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd">
  <metadata>
    <name>${filename}</name>
  </metadata>
  <trk>
    <name>${filename}</name>
    <trkseg>
`;

  coords.forEach(pt => {
    gpx += `      <trkpt lat="${pt.lat.toFixed(6)}" lon="${pt.lng.toFixed(6)}"></trkpt>\n`;
  });

  gpx += `    </trkseg>
  </trk>
</gpx>`;

  const blob = new Blob([gpx], { type: 'application/gpx+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filename || 'activity'}.gpx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Builds the dynamic bookmarklet installer.
 */
function generateBookmarklet() {
  const bookmarkletLink = document.getElementById('bookmarklet-link');
  if (!bookmarkletLink) return;

  // The code that will execute when the bookmark is clicked on relive.com
  const code = `(function() {
    var html = document.documentElement.outerHTML;
    var title = "Activite_GPX";
    var titleMatch = html.match(/<title>([^<]+)<\\/title>/i);
    if (titleMatch && titleMatch[1]) {
      title = titleMatch[1].replace(/\\s*\\|\\s*[^|]+$/i, "").trim().replace(/[^a-zA-Z0-9À-ÿ\\s_-]/g, "").replace(/\\s+/g, "_");
    }
    
    var coordRegex = /\\[\\s*(-?\\d+\\.\\d{3,8})\\s*,\\s*(-?\\d+\\.\\d{3,8})\\s*\\]/g;
    var matches = [];
    var match;
    while ((match = coordRegex.exec(html)) !== null) {
      matches.push({ lat: parseFloat(match[1]), lng: parseFloat(match[2]) });
    }
    
    if (matches.length === 0) {
      alert("Aucune coordonnée trouvée sur la page. Assurez-vous que la carte est affichée à l\\'écran.");
      return;
    }
    
    var tracks = [];
    var currentTrack = [];
    for (var i = 0; i < matches.length; i++) {
      var pt = matches[i];
      if (Math.abs(pt.lat) > 90 || Math.abs(pt.lng) > 180) continue;
      if (currentTrack.length === 0) {
        currentTrack.push(pt);
      } else {
        var lastPt = currentTrack[currentTrack.length - 1];
        var latDiff = Math.abs(pt.lat - lastPt.lat);
        var lngDiff = Math.abs(pt.lng - lastPt.lng);
        if (latDiff < 0.2 && lngDiff < 0.2) {
          if (latDiff > 0.000001 || lngDiff > 0.000001) {
            currentTrack.push(pt);
          }
        } else {
          if (currentTrack.length >= 10) tracks.push(currentTrack);
          currentTrack = [pt];
        }
      }
    }
    if (currentTrack.length >= 10) tracks.push(currentTrack);
    
    if (tracks.length === 0) {
      alert("Aucun tracé GPS valide détecté.");
      return;
    }
    
    tracks.sort(function(a, b) { return b.length - a.length; });
    var coords = tracks[0];
    
    var gpx = '<?xml version="1.0" encoding="UTF-8"?>\\n<gpx version="1.1" creator="GPX Extractor" xmlns="http://www.topografix.com/GPX/1/1">\\n  <trk>\\n    <name>' + title + '</name>\\n    <trkseg>\\n';
    coords.forEach(function(pt) {
      gpx += '      <trkpt lat="' + pt.lat.toFixed(6) + '" lon="' + pt.lng.toFixed(6) + '"></trkpt>\\n';
    });
    gpx += '    </trkseg>\\n  </trk>\\n</gpx>';
    
    var blob = new Blob([gpx], { type: "application/gpx+xml;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = title + ".gpx";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  })();`;

  // Minimise code spacing and set href
  const bookmarkletCode = `javascript:${encodeURIComponent(code.replace(/\s+/g, ' '))}`;
  bookmarkletLink.setAttribute('href', bookmarkletCode);
}
