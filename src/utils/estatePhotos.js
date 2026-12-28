const photos = {
  "31": [
    "Almonte",
    [
      "/inmuebles/DE0578-1.jpg",
      "/inmuebles/DE0578-2.jpg",
      "/inmuebles/DE0578-3.jpg",
      "/inmuebles/DE0578-4.jpg"
    ]
  ],
  "27": [
    "Sotogrande",
    [
      "/inmuebles/DE0063-1.webp",
      "/inmuebles/DE0063-2.webp",
      "/inmuebles/DE0063-3.webp",
      "/inmuebles/DE0063-4.webp"
    ]
  ],
  "26": [
    "Constantina",
    [
      "/inmuebles/DE0130-1.webp",
      "/inmuebles/DE0130-2.webp",
      "/inmuebles/DE0130-3.webp",
      "/inmuebles/DE0130-4.webp",
      "/inmuebles/DE0130-5.webp",
      "/inmuebles/DE0130-6.webp"
    ]
  ],
  "19": [
    "Jimena de la Frontera",
    [
      "/inmuebles/DE0722-1.jpg",
      "/inmuebles/DE0722-2.jpg",
      "/inmuebles/DE0722-3.jpg"
    ]
  ],
  "15": [
    "Jimena de la Frontera",
    [
      "/inmuebles/DE0649-1.jpg",
      "/inmuebles/DE0649-2.jpg",
      "/inmuebles/DE0649-3.jpg"
    ]
  ],
  "13": [
    "Gaucín",
    [
      "/inmuebles/DE0646-1.jpg",
      "/inmuebles/DE0646-2.jpg",
      "/inmuebles/DE0646-3.jpg",
      "/inmuebles/DE0646-4.jpg"
    ]
  ],
  "12": [
    "Almonte",
    [
      "/inmuebles/DE0609-1.jpg",
      "/inmuebles/DE0609-2.jpg",
      "/inmuebles/DE0609-3.jpg"
    ]
  ],
  "11": [
    "Jimena de la Frontera",
    [
      "/inmuebles/DE0636-1.jpg",
      "/inmuebles/DE0636-2.jpg",
      "/inmuebles/DE0636-3.jpg"
    ]
  ],
  "8": [
    "Jimena de la Frontera",
    [
      "/inmuebles/DE0702-1.jpg",
      "/inmuebles/DE0702-2.jpg",
      "/inmuebles/DE0702-3.jpg",
      "/inmuebles/DE0702-4.jpg"
    ]
  ],
  "7": [
    "Ronda",
    [
      "/inmuebles/DE0359-1.jpg",
      "/inmuebles/DE0359-2.jpg",
      "/inmuebles/DE0359-3.jpg",
      "/inmuebles/DE0359-4.jpg"
    ]
  ],
  "6": [
    "Olivenza",
    [
      "/inmuebles/DE0666-1.jpg",
      "/inmuebles/DE0666-2.jpg",
      "/inmuebles/DE0666-3.jpg",
      "/inmuebles/DE0666-4.jpg"
    ]
  ]
};

export function estatePhotos(item) {
    const entry = photos[item?.id];
    return entry && entry[0] === item.city ? entry[1] : [];
}

export function publicEstate(item) {
    const [image] = estatePhotos(item);
    if (!image) return item;
    // DE0359, dossier pp. 1, 2 and 13. Only correct the known legacy value.
    let plot = item.plot;
    if (item.id === 7 && Number(plot) === 700000) plot = 70000;
    // DE0722, dossier p. 2. Legacy row stores 48 in the square-metre field.
    if (item.id === 19 && Number(plot) === 48) plot = 482000;
    return { ...item, plot, image };
}

export function absolutePhoto(url) {
    return url?.startsWith('/inmuebles/') ? 'https://www.azimutproperty.com' + url : url;
}
