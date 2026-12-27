import { publicEstate, estatePhotos, absolutePhoto } from '../utils/estatePhotos';
import guides from '../components/editorial.json';
import { Editorial } from '../components/Editorial';
import React, { useEffect, useState, useRef, lazy, Suspense } from 'react';
import { useParams, Link, useNavigate, useLocation } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { useProperties } from '../context/PropertiesContext';
import SEO from '../components/SEO';
import { isPropertySold } from '../constants/soldProperties';
import { MapPin, Bed, Bath, Maximize, Home, Check, ArrowLeft, Mail, Grid, FileText, X } from 'lucide-react';
import '../styles/Home.css'; // Reusing global styles
import '../styles/PropertyDetail.css'; // New responsive styles
import PropertyInquiryForm from '../components/PropertyInquiryForm';
import ShortlistButton from '../components/ShortlistButton';
import { CONTACT_EMAIL, CONTACT_OPEN_EVENT, contactMailto } from '../constants/contact';
import { propertySeoTitle, propertySeoDescription, landLabel } from '../utils/propertySeo';

import { getOptimizedImageUrl } from '../utils/imageOptimizer';
import { extractIdFromSlug, generatePropertySlug, generatePropertyPath, slugifyLocation } from '../utils/slugify';
import { getVideoLanguageLabel, spanishVideosFirst } from '../utils/videoLanguage';

// Lazy-load Leaflet map — saves ~153KB from initial bundle
const PropertyMap = lazy(() => import('../components/PropertyMap'));

/**
 * Descriptions are written in Markdown and were being dumped straight into
 * <p> tags, so "### Jardines italianos, lago y gruta" printed its hashes on
 * the page — 6 of them on the Constantina hacienda, 3 on the Sotogrande
 * palace — and every one of those headings, the ones carrying the words a
 * buyer actually searches for, counted as plain text.
 *
 * They render as <h3> because the section they live under ("Description") is
 * the <h2>: a heading must not outrank its own section.
 *
 * Single newlines inside a block are the author's hard wrap at ~90 columns,
 * not line breaks the reader should see. They collapse to spaces here so the
 * paragraph reflows on a phone instead of breaking mid-sentence.
 */
const renderDescription = (description) => {
    if (!description) return null;

    return description.split('\n\n').map((block, idx) => {
        const text = block.trim();
        if (!text) return null;

        const [firstLine, ...rest] = text.split('\n');
        const heading = firstLine.match(/^#{2,4}\s+(.+)$/);

        if (heading) {
            const body = rest.join(' ').replace(/\s+/g, ' ').trim();
            return (
                <React.Fragment key={idx}>
                    <h3 className="description-heading">{heading[1].trim()}</h3>
                    {body && <p style={{ marginBottom: '1rem', lineHeight: '1.8' }}>{body}</p>}
                </React.Fragment>
            );
        }

        return (
            <p key={idx} style={{ marginBottom: '1rem', lineHeight: '1.8' }}>
                {text.replace(/\s+/g, ' ')}
            </p>
        );
    });
};

/**
 * What a photo shows, for its alt text. property_media.title holds one of two
 * things, and both carry that information:
 *
 *   "Pool seen through the olive trees"           a caption someone wrote
 *   "hacienda-constantina-05-piscina-olivos.webp" the uploaded file name
 *
 * A written caption is used as it stands. A file name is unpacked: everything
 * up to and including the sequence number is the property slug, so only what
 * follows describes the shot. Names with no hyphens are the legacy random
 * uploads ("f3qx6ftjnpf.jpg") and mean nothing — those return empty and the
 * call site falls back to the numbered template.
 */
const captionFromMedia = (title) => {
    const raw = (title || '').trim();
    if (!raw) return '';

    // Spaces and no file extension: already prose, leave it alone.
    if (/\s/.test(raw) && !/\.[a-z0-9]{2,5}$/i.test(raw)) return raw;

    const base = raw.replace(/\.[a-z0-9]+$/i, '');
    const words = base.split('-').filter(Boolean);
    if (words.length < 3) return '';

    const sequence = words.findIndex(word => /^\d+$/.test(word));
    const described = sequence === -1 ? [] : words.slice(sequence + 1);
    if (described.length < 1) return '';

    const text = described.join(' ');
    return text.charAt(0).toUpperCase() + text.slice(1);
};

const PropertyDetail = () => {
    const { id: urlParam } = useParams();
    const navigate = useNavigate();
    const { pathname } = useLocation();
    // `properties` is taken here rather than by calling useProperties() again down
    // in the JSX: that second call sits after an early return, so the hook count
    // differed between renders.
    const { properties, getPropertyById, getPropertyMedia, loading: contextLoading, error: catalogError } = useProperties();

    // Resolved before the first render, not inside the effect. Returning a
    // spinner first meant react-helmet-async's opening flush declared no tags,
    // so it stripped the prerendered canonical, description and og tags and
    // never put them back — every listing lost its head after hydration while
    // BlogPost, which finds its post on the first render, kept all of its.
    // With the prerendered data island seeded into the context this lookup
    // succeeds immediately; without one it returns undefined and the effect
    // fills it in as before.
    const initialProperty = getPropertyById(
        isNaN(parseInt(urlParam, 10)) ? extractIdFromSlug(urlParam) : urlParam
    ) || null;

    const [property, setProperty] = useState(() => publicEstate(initialProperty));
    const [media, setMedia] = useState({ images: [], plans: [], videos: [] });
    const [loading, setLoading] = useState(!initialProperty);
    const [selectedPhoto, selectPhoto] = useState(null);
    const [failedPhotos, setFailedPhotos] = useState([]);
    const [showLightbox, setShowLightbox] = useState(false);

    // The enquiry form sits in the right column on desktop and below the whole
    // listing on a phone — 4.320px down, past description, features, videos and
    // map. The site-wide contact bar (ContactCTA, in Layout) keeps the ask on
    // screen here as "Solicitar dossier" with this listing filled in.
    const lightboxCloseRef = useRef(null);

    // A lightbox that only closes by clicking its backdrop is a trap for anyone
    // on a keyboard: Escape closes it, and focus moves to the close button so
    // the next Tab stays inside the overlay instead of wandering the page under it.
    useEffect(() => {
        if (!showLightbox) return;
        const onKeyDown = (event) => {
            if (event.key === 'Escape') setShowLightbox(false);
        };
        document.addEventListener('keydown', onKeyDown);
        lightboxCloseRef.current?.focus();
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [showLightbox]);

    // The map is already a lazy chunk, but lazy only defers the download — the
    // component still mounts on load, and mounting is what fires ~14 tile
    // requests to openstreetmap.org. Googlebot's renderer cannot fetch those
    // (OSM's robots.txt disallows it), so they burned its resource budget on
    // every listing. Hold the mount until the section is actually near the
    // viewport: a crawler that never scrolls never pays for a map nobody saw.
    const mapRef = useRef(null);
    // A browser without IntersectionObserver starts with the map already
    // enabled, decided here rather than switched on from inside the effect so
    // the effect carries no synchronous setState.
    const [mapInView, setMapInView] = useState(
        typeof IntersectionObserver === 'undefined'
    );

    // One element for both the not-yet-observed and the chunk-loading states, so
    // the panel never changes height between them.
    const mapPlaceholder = (
        <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--surface-sunken)' }}>
            Loading map...
        </div>
    );

    useEffect(() => {
        const node = mapRef.current;
        if (!node || mapInView) return;
        const observer = new IntersectionObserver(
            ([entry]) => {
                if (entry.isIntersecting) {
                    setMapInView(true);
                    observer.disconnect();
                }
            },
            { rootMargin: '300px' }
        );
        observer.observe(node);
        return () => observer.disconnect();
    }, [mapInView, property]);

    useEffect(() => {
        const loadData = async () => {
            // Never swap a rendered listing back for a spinner: unmounting SEO
            // would strip the head tags again, which is the bug this page just
            // came out of. Media arrives into an already-painted page.
            if (!initialProperty) setLoading(true);

            // Extract ID from URL parameter (could be slug or numeric ID)
            let propertyId = urlParam;

            // If it's a slug, extract the ID
            if (isNaN(parseInt(urlParam, 10))) {
                propertyId = extractIdFromSlug(urlParam);
            }

            // 1. Get Property Basic Info
            const prop = publicEstate(getPropertyById(propertyId));
            if (prop) {
                setProperty(prop);

                // Generate the canonical path for this property
                const canonicalSlug = generatePropertySlug(prop);
                const canonicalPath = generatePropertyPath(prop);

                // If the current URL doesn't match the canonical slug, redirect
                if (urlParam !== canonicalSlug) {
                    navigate(canonicalPath, { replace: true });
                }

                // 2. Get Property Media
                const mediaResult = await getPropertyMedia(propertyId);
                if (mediaResult.success) {
                    const allMedia = mediaResult.data || [];
                    const images = allMedia.filter(m => m.type === 'image');

                    // If property has a main image in the record but it's not in the media table yet (legacy), add it
                    if (prop.image && !images.find(img => img.url === prop.image)) {
                        images.unshift({ url: prop.image, id: 'main', type: 'image' });
                    }

                    setMedia({
                        images: images,
                        plans: allMedia.filter(m => m.type === 'plan'),
                        videos: spanishVideosFirst(allMedia.filter(m => m.type === 'video'))
                    });
                }
            }
            setLoading(false);
        };

        if (!contextLoading) {
            loadData();
        }
    }, [urlParam, contextLoading, getPropertyById, getPropertyMedia, navigate]);

    if (loading || contextLoading) return <div className="loading-screen"><div className="spinner"></div></div>;

    // Deliberately NOT noindex, and the canonical stays on this URL.
    //
    // This branch does not only mean "no such listing". PropertiesContext swallows a
    // failed Supabase query into `error` and leaves `properties` empty with `loading`
    // false, so a network blip lands here too — and it declared BOTH
    // `noindex, nofollow` AND (with no `url` prop) a canonical pointing at the home
    // page, overriding the correct tags baked into the prerendered HTML. Search
    // Console rejected /property/finca-jimena-de-la-frontera-8 on 17 Aug 2026 for
    // exactly that, while the served HTML and a normal browser both showed
    // "index, follow".
    //
    // Nothing is lost by dropping it: a URL that never existed never reaches React,
    // because vercel.json's rewrites are scoped and the edge answers a real 404 first.
    if (!property && catalogError && guides[pathname]) {
        const fallback = guides[pathname];
        return <main className="container">
            <SEO title={fallback.title} description={fallback.desc} url={pathname} lang="es" />
            <h1>{fallback.h1}</h1><p>{fallback.lead}</p>
            <p role="status">No se han podido actualizar los datos de la ficha. Confirma la disponibilidad antes de organizar una visita.</p>
            <button type="button" onClick={() => window.location.reload()}>Volver a cargar</button>
            <Link to="/contact">Consultar disponibilidad</Link>
        </main>;
    }
    if (!property) {
        return (
            <div className="container" style={{ padding: '4rem', textAlign: 'center' }}>
                <SEO title="Inmueble no encontrado" url={pathname} lang="es" />
                <h2>Inmueble no encontrado</h2>
                <Link to="/venta" className="btn">Volver al catálogo</Link>
            </div>
        );
    }

    if (isPropertySold(property.id)) {
        return (
            <section className="container" style={{ padding: '4rem 1rem' }}>
                <SEO
                    title="Villa vendida en Sotogrande Alto"
                    description="Esta villa en Sotogrande Alto ha sido vendida y ya no está disponible."
                    url={generatePropertyPath(property)}
                    lang="es"
                />
                <h1>Villa en Sotogrande Alto</h1>
                <p><strong>Vendida</strong> <span lang="en">/ Sold</span></p>
                <p>Esta propiedad ya no está disponible.</p>
                <Link to="/venta" className="btn">Ver propiedades disponibles</Link>
            </section>
        );
    }

    const { images } = media;
    const local = estatePhotos(property);
    const remote = images.filter(img => !failedPhotos.includes(img.url) && !local.includes(img.url) && !(property.id === 8 &&
        ['ele1f01cu5.jpg', 'tlu269ikf6p.jpg', '9wvy58hm85h.jpg', '0v0r8kqrg5g.jpg'].includes(img.url?.split('?')[0].split('/').pop())));
    const displayImages = local.length
        ? [...local.map(url => ({ url, id: url, type: 'image' })), ...remote]
        : images.length > 0 ? images : [{ url: property.image || '/media/placeholder.svg', id: 'placeholder' }];

    // Lead with what the photo shows, then say which property it belongs to.
    // Photos with no usable file name keep the numbered form so the alt is
    // never empty and never a duplicate of its neighbour.
    const imageAlt = (img, idx) => {
        const caption = captionFromMedia(img?.title);
        if (!caption) {
            return `${property.title} — ${property.type} en ${property.city}, foto ${idx + 1} de ${displayImages.length}`;
        }
        // Several titles already name the town ("...en Constantina, Sevilla"),
        // and repeating it would end the alt with "Constantina, Sevilla, Constantina".
        const namesCity = property.title?.toLowerCase().includes((property.city || '').toLowerCase());
        return namesCity
            ? `${caption} — ${property.title}`
            : `${caption} — ${property.title}, ${property.city}`;
    };

    // Safe Coordinate Handling
    const lat = parseFloat(property.latitude);
    const lng = parseFloat(property.longitude);
    const hasCoordinates = !isNaN(lat) && !isNaN(lng) && lat !== 0 && lng !== 0;

    // Build rich SEO meta description
    const plotDisplay = property.plot > 0
        ? (property.type?.trim().toLowerCase() === 'finca'
            ? `${(Number(property.plot) / 10000).toLocaleString(undefined, { maximumFractionDigits: 1 })} ha de parcela`
            : `${Number(property.plot).toLocaleString()} m² de parcela`)
        : '';

    // Schema.org Structured Data - RealEstateListing
    const canonicalSlug = generatePropertySlug(property);
    const canonicalPropertyPath = generatePropertyPath(property);
    const guide = guides[canonicalPropertyPath];
    const canonicalUrl = `https://www.azimutproperty.com${canonicalPropertyPath}`;

    const activeImage = Math.max(0, displayImages.findIndex(img => img.url === selectedPhoto));
    const imageObjects = displayImages.map((img, idx) => ({
        "@type": "ImageObject",
        "url": absolutePhoto(img.url),
        "caption": imageAlt(img, idx)
    }));

    const schemaData = {
        "@context": "https://schema.org",
        "@type": "RealEstateListing",
        "@id": `${canonicalUrl}#listing`,
        "name": property.title,
        "description": property.description,
        "url": canonicalUrl,
        "image": imageObjects,
        "datePosted": property.created_at,
        "offers": property.price_on_demand
            ? { "@type": "Offer", "availability": "https://schema.org/InStock" }
            : { "@type": "Offer", "price": String(property.price), "priceCurrency": "EUR", "availability": "https://schema.org/InStock" },
        "address": {
            "@type": "PostalAddress",
            "addressLocality": property.city,
            "addressRegion": property.province,
            "addressCountry": "ES"
        },
        ...(hasCoordinates && {
            "geo": {
                "@type": "GeoCoordinates",
                "latitude": lat,
                "longitude": lng
            }
        }),
        ...(property.bedrooms > 0 && { "numberOfBedrooms": property.bedrooms }),
        ...(property.bathrooms > 0 && { "numberOfBathroomsTotal": property.bathrooms }),
        ...(property.area > 0 && {
            "floorSize": {
                "@type": "QuantitativeValue",
                "value": property.area,
                "unitCode": "MTK"
            }
        }),
        ...(property.plot > 0 && {
            "lotSize": {
                "@type": "QuantitativeValue",
                "value": property.plot,
                "unitCode": "MTK"
            }
        }),
        ...(property.features && property.features.length > 0 && {
            "amenityFeature": property.features.map(f => ({
                "@type": "LocationFeatureSpecification",
                "name": f,
                "value": true
            })),
            "additionalProperty": [
                ...property.features.map(f => ({
                    "@type": "PropertyValue",
                    "name": f,
                    "value": f
                })),
                { "@type": "PropertyValue", "name": "Tipo de inmueble", "value": property.type }
            ]
        }),
        "broker": {
            "@type": "RealEstateAgent",
            "@id": "https://www.azimutproperty.com/#organization",
            "name": "Azimut Property",
            "url": "https://www.azimutproperty.com",
            "email": CONTACT_EMAIL
        }
    };

    // Breadcrumb schema
    const breadcrumbSchema = {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        "itemListElement": [
            { "@type": "ListItem", "position": 1, "name": "Inicio", "item": "https://www.azimutproperty.com/" },
            { "@type": "ListItem", "position": 2, "name": "Propiedades", "item": "https://www.azimutproperty.com/venta" },
            { "@type": "ListItem", "position": 3, "name": property.province, "item": `https://www.azimutproperty.com/venta/${slugifyLocation(property.province)}` },
            { "@type": "ListItem", "position": 4, "name": property.city, "item": `https://www.azimutproperty.com/venta/${slugifyLocation(property.city)}` },
            { "@type": "ListItem", "position": 5, "name": property.title, "item": canonicalUrl }
        ]
    };

    // FAQPage schema for property-specific questions
    const joinList = (items) => items.length > 2
        ? `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`
        : items.join(' y ');
    const roomsAndArea = [
        property.bedrooms > 0 && `${property.bedrooms} dormitorios`,
        property.bathrooms > 0 && `${property.bathrooms} baños`,
        property.area > 0 && `${Number(property.area).toLocaleString()} m² construidos`,
    ].filter(Boolean);
    const offersSentence = roomsAndArea.length > 0
        ? ` Esta ${property.type?.toLowerCase()} en ${property.city}, ${property.province} ofrece ${joinList(roomsAndArea)}.`
        : '';
    const describeSpecs = (subject) => roomsAndArea.length > 0
        ? `${subject} ofrece ${joinList(roomsAndArea)}${plotDisplay ? ` en ${plotDisplay}` : ''}.`
        : plotDisplay
            ? `${subject} tiene ${plotDisplay} en ${property.city}, ${property.province}.`
            : `${subject} se encuentra en ${property.city}, ${property.province}.`;
    const propertyFaqs = [
        {
            q: `¿Cuál es el precio de ${property.title} en ${property.city}?`,
            a: property.price_on_demand
                ? `El precio de ${property.title} se consulta directamente. Contacte con Azimut Property para una consulta privada.`
                : `${property.title} tiene un precio de €${property.price?.toLocaleString()}.${offersSentence}`
        },
        {
            q: `¿Dónde se encuentra ${property.title}?`,
            a: `${property.title} se encuentra en ${property.city}, en la provincia de ${property.province}, Andalucía, España. ${property.city} es conocida por su belleza natural y su encanto auténticamente andaluz.`
        },
        {
            q: `¿Qué características tiene ${property.title}?`,
            a: property.features && property.features.length > 0
                ? `Características de ${property.title}: ${property.features.join(', ')}. ${describeSpecs('El inmueble')}`
                : describeSpecs(property.title)
        },
        {
            q: `¿Puede un extranjero comprar un inmueble en ${property.city}, España?`,
            a: `Sí, no existe ninguna restricción para que los compradores extranjeros adquieran inmuebles en ${property.city} ni en ninguna parte de España. Los ciudadanos de la UE y de fuera de la UE pueden comprar libremente. Azimut Property gestiona todo el proceso, incluida la solicitud del NIE, la due diligence y el cierre ante notario.`
        }
    ];

    const faqSchema = {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        "mainEntity": propertyFaqs.map(faq => ({
            "@type": "Question",
            "name": faq.q,
            "acceptedAnswer": {
                "@type": "Answer",
                "text": faq.a
            }
        }))
    };

    return (
        <div className="page property-detail-page">
            {/* Spanish title and description built from the listing's own data
                (see utils/propertySeo.js); the page is lang="es". */}
            <SEO
                title={guide?.title || propertySeoTitle(property, properties)}
                description={guide?.desc || propertySeoDescription(property)}
                image={absolutePhoto(displayImages[0]?.url)}
                imageAlt={`${property.title} — ${property.city}`}
                url={canonicalPropertyPath}
                type="article"
                lang="es"
                keywords={`${property.type} ${property.city}, comprar ${property.type?.toLowerCase()} ${property.city}, ${property.type?.toLowerCase()} en venta ${property.province}, inmobiliaria de lujo ${property.city}, inmueble ${property.city} España, finca ${property.city}, finca rústica ${property.province}`}
            />
            <Helmet>
                <script type="application/ld+json">
                    {JSON.stringify(schemaData)}
                </script>
                <script type="application/ld+json">
                    {JSON.stringify(breadcrumbSchema)}
                </script>
                <script type="application/ld+json">
                    {JSON.stringify(faqSchema)}
                </script>
            </Helmet>

            {/* Breadcrumbs UI */}
            <div className="container property-header-container">
                <nav className="breadcrumbs" aria-label="Ruta de navegación">
                    <ol>
                        <li><Link to="/">Inicio</Link></li>
                        <li aria-hidden="true" className="breadcrumb-sep">/</li>
                        <li><Link to="/venta">Propiedades</Link></li>
                        <li aria-hidden="true" className="breadcrumb-sep">/</li>
                        <li>
                            <Link to={`/venta/${slugifyLocation(property.province)}`}>
                                {property.province}
                            </Link>
                        </li>
                        <li aria-hidden="true" className="breadcrumb-sep">/</li>
                        <li>
                            <Link to={`/venta/${slugifyLocation(property.city)}`}>
                                {property.city}
                            </Link>
                        </li>
                        <li aria-hidden="true" className="breadcrumb-sep">/</li>
                        <li><span aria-current="page">{property.title}</span></li>
                    </ol>
                </nav>
            </div>

            {/* ERROR FIX: Only render gallery if we have images */}
            <div className="container">
                {/* GALLERY SECTION */}
                <div className="property-gallery-container">
                    {/* Main Image */}
                    <div className="gallery-main">
                        <button
                            type="button"
                            className="gallery-main-trigger"
                            onClick={() => setShowLightbox(true)}
                            aria-label={`Ver a pantalla completa — ${imageAlt(displayImages[activeImage], activeImage)}`}
                        >
                            {/* The LCP element. The optimiser serves 400, 800 or 1600 px,
                                so the descriptors name the width actually served (the
                                second one read 1200w for a 1600 px file), and sizes
                                matches the 768 px column the photo fills on desktop. */}
                            <img
                                src={getOptimizedImageUrl(displayImages[activeImage]?.url, { width: 800 })}
                                srcSet={`${getOptimizedImageUrl(displayImages[activeImage]?.url, { width: 800 })} 800w, ${getOptimizedImageUrl(displayImages[activeImage]?.url, { width: 1600 })} 1600w`}
                                sizes="(max-width: 900px) 100vw, 768px"
                                alt={imageAlt(displayImages[activeImage], activeImage)}
                                width={1200}
                                height={800}
                                fetchpriority="high"
                            />
                        </button>
                        <div className="price-tag">
                            {property.price_on_demand ? "Precio a consultar" :`€${property.price?.toLocaleString()}`}
                            {!property.price_on_demand && property.price && property.area > 0 && (
                                <span style={{ fontSize: '0.75rem', opacity: 0.85, display: 'block', marginTop: '2px' }}>
                                    €{Math.round(property.price / property.area).toLocaleString()}/m²
                                </span>
                            )}
                            {/* Where and how big, beside the price, so the first screen
                                answers the three questions a visitor arrives with. */}
                            <span className="price-tag-meta">
                                {[`${property.city}, ${property.province}`, landLabel(property), property.area > 0 ? `${Number(property.area).toLocaleString('es-ES')} m² construidos` : '']
                                    .filter(Boolean)
                                    .join(' · ')}
                            </span>
                        </div>
                        {/* The ask beside the price, on the first screen. On desktop
                            the enquiry form already shows at the fold, so the
                            floating button steps aside; this keeps "Solicitar
                            dossier" in view without scrolling. Phones get the
                            fixed bar instead (see ContactCTA). */}
                        <button
                            type="button"
                            className="gallery-dossier-btn"
                            onClick={() => window.dispatchEvent(new Event(CONTACT_OPEN_EVENT))}
                            aria-haspopup="dialog"
                            aria-label={`Solicitar dossier de ${property.title.trim()} por email`}
                        >
                            <Mail size={16} strokeWidth={1.5} aria-hidden="true" />
                            Solicitar dossier
                        </button>
                    </div>

                    {/* Thumbnails Grid */}
                    <div className="gallery-thumbnails">
                        {displayImages.map((img, idx) => (
                            <button
                                type="button"
                                key={img.id}
                                className="thumbnail-item"
                                onClick={() => selectPhoto(img.url)}
                                aria-current={activeImage === idx ? 'true' : undefined}
                                style={{
                                    opacity: activeImage === idx ? 1 : 0.6,
                                    border: activeImage === idx ? '2px solid var(--gold-ink)' : 'none',
                                }}
                            >
                                <img
                                    src={getOptimizedImageUrl(img.url, { width: 200, height: 150, resize: 'cover' })}
                                    onError={local.length && !local.includes(img.url)
                                        ? () => setFailedPhotos(previous => [...previous, img.url])
                                        : undefined}
                                    alt={imageAlt(img, idx)}
                                    width={200}
                                    height={150}
                                    loading="lazy"
                                />
                            </button>
                        ))}
                    </div>
                </div>

                <div className="property-content-layout">
                    {/* LEFT COLUMN: Details */}
                    <div className="property-main-info">
                        <div className="location-badge">
                            <MapPin size={16} /> {property.city}, {property.province}
                        </div>

                        <h1 className="property-title">{guide?.h1 || (property.id === 8 && local.length ? 'Los Hornillos · Finca de 154 ha en Jimena de la Frontera' : property.title)}</h1>
                            {guide && <p>{guide.lead}</p>}

                        {/* Specs Bar */}
                        <div className="specs-bar">
                            {property.bedrooms > 0 && (
                                <div className="spec-item">
                                    <Bed size={24} color="var(--ink-500)" />
                                    <div>
                                        <span className="spec-value">{property.bedrooms}</span>
                                        <span className="spec-label">Dormitorios</span>
                                    </div>
                                </div>
                            )}
                            {property.bathrooms > 0 && (
                                <div className="spec-item">
                                    <Bath size={24} color="var(--ink-500)" />
                                    <div>
                                        <span className="spec-value">{property.bathrooms}</span>
                                        <span className="spec-label">Baños</span>
                                    </div>
                                </div>
                            )}
                            {property.area > 0 && (
                                <div className="spec-item">
                                    <Maximize size={24} color="var(--ink-500)" />
                                    <div>
                                        <span className="spec-value">{Number(property.area).toLocaleString()} m²</span>
                                        <span className="spec-label">Construidos</span>
                                    </div>
                                </div>
                            )}
                            {property.plot > 0 && (
                                <div className="spec-item">
                                    <Home size={24} color="var(--ink-500)" />
                                    <div>
                                        <span className="spec-value">
                                            {property.type?.trim().toLowerCase() === 'finca'
                                                ? `${(Number(property.plot) / 10000).toLocaleString(undefined, { maximumFractionDigits: 2 })} ha`
                                                : `${Number(property.plot).toLocaleString()} m²`
                                            }
                                        </span>
                                        <span className="spec-label">Parcela</span>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Description */}
                        <div className="content-section">
                            <h2 className="section-title">Descripción</h2>
                            <div className="description-text">
                                 {guide && <Editorial page={guide} form />}
                            {renderDescription(property.description)}
                            {canonicalPropertyPath === '/property/finca-olivenza-6' &&
                                <Link to="/blog/a-hidden-gem-on-the-border-exclusivity-on-the-shores-of-the-alqueva-reservoir-2">Guía de compra a orillas de Alqueva (en inglés)</Link>}
                            </div>
                        </div>

                        {/* Features */}
                        {property.features && property.features.length > 0 && (
                            <div className="content-section">
                                <h2 className="section-title">Características</h2>
                                <div className="features-grid">
                                    {property.features.map((feature, idx) => (
                                        <div key={idx} className="feature-tag">
                                            <div className="check-icon">
                                                <Check size={14} />
                                            </div>
                                            {feature}
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* Plans Section */}
                        {media.plans.length > 0 && (
                            <div className="content-section">
                                <h2 className="section-title">Planos</h2>
                                <div className="plans-grid" style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem' }}>
                                    {media.plans.map(plan => (
                                        <a key={plan.id} href={plan.url} className="plan-link" target="_blank" rel="noopener noreferrer">
                                            <FileText size={24} color="var(--gold-ink)" />
                                            <span>{plan.title || 'Ver plano'}</span>
                                        </a>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* Videos Section */}
                        {media.videos.length > 0 && (
                            <div className="content-section">
                                <h2 className="section-title">Vídeos</h2>
                                <div className="media-grid">
                                    {media.videos.map((video, index) => {
                                        // Uploaded titles are often just the file name ("25_en.mp4").
                                        // Printing that on a listing reads as an unfinished page, so a
                                        // filename only ever contributes the language it names.
                                        const rawTitle = (video.title || '').trim();
                                        const isFilename = /\.(mp4|mov|webm|m4v|avi)$/i.test(rawTitle);
                                        const caption = isFilename ? getVideoLanguageLabel(rawTitle) : rawTitle;
                                        const label = caption
                                            ? `${property.title} — ${caption}`
                                            : `${property.title} — video ${index + 1} of ${media.videos.length}`;
                                        return (
                                        <div key={video.id} className="video-container">
                                            {/* Without a poster the player is a black rectangle until
                                                someone gambles on it. The listing's own first photo is
                                                the frame most likely to earn that click, and preload
                                                stays off so a 22MB file is never fetched unasked. */}
                                            <video
                                                controls
                                                aria-label={label}
                                                poster={getOptimizedImageUrl(displayImages[0]?.url, { width: 1200, height: 800, resize: 'cover' })}
                                                preload="none"
                                                style={{ width: '100%', maxHeight: '500px', display: 'block' }}
                                                crossOrigin="anonymous"
                                            >
                                                <source src={video.url} type="video/mp4" />
                                                Your browser does not support the video tag.
                                            </video>
                                            {caption && <div className="video-caption">{caption}</div>}
                                        </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        {/* Map Section */}
                        {hasCoordinates && (
                            <div className="content-section">
                                <h2 className="section-title">Ubicación</h2>
                                <div className="map-container" ref={mapRef} style={{ height: '400px' }}>
                                    {mapInView ? (
                                        <Suspense fallback={mapPlaceholder}>
                                            <PropertyMap lat={lat} lng={lng} title={property.title} />
                                        </Suspense>
                                    ) : mapPlaceholder}
                                </div>
                            </div>
                        )}

                    </div>

                    {/* RIGHT COLUMN: Contact Agent */}
                    <div className="property-sidebar-wrapper">
                        <div className="agent-card" style={{ padding: 0, border: 'none', boxShadow: 'none' }}>
                            <span id="consulta-ficha" />
                        <PropertyInquiryForm propertyId={property.id} propertyTitle={property.title} />
                        </div>
                        
                        {/* QUICK CONTACT BUTTONS */}
                        <div className="quick-contact-actions" style={{ marginTop: '1.5rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                            <ShortlistButton property={property} variant="labelled" />
                            <a
                                href={contactMailto({
                                    subject: `Solicitud de dossier: ${property.title.trim()} (Ref. ${property.id}) — ${canonicalUrl}`,
                                })}
                                className="email-contact-btn"
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: '0.5rem',
                                    background: 'var(--surface-dark)',
                                    color: 'var(--ink-inverse)',
                                    padding: '0.75rem',
                                    borderRadius: '0.5rem',
                                    fontWeight: '600',
                                    textDecoration: 'none',
                                    transition: 'opacity 0.2s'
                                }}
                            >
                                <Mail size={18} aria-hidden="true" /> Escríbanos sobre este inmueble
                            </a>
                        </div>
                    </div>
                </div>

                {/* FAQ SECTION — Boosts AI citation & GEO visibility */}
                <div className="property-faqs" style={{ marginTop: '4rem', borderTop: '1px solid var(--border)', paddingTop: '3rem' }}>
                    <h2 style={{ fontSize: '1.75rem', marginBottom: '1.5rem', color: 'var(--ink-800)' }}>Preguntas frecuentes</h2>
                    <div style={{ display: 'grid', gap: '1rem' }}>
                        {propertyFaqs.map((faq, idx) => (
                            <details key={idx} style={{ background: 'var(--surface-sunken)', padding: '1.25rem 1.5rem', borderRadius: '0.75rem', cursor: 'pointer' }}>
                                <summary style={{ fontWeight: '600', color: 'var(--ink-800)', fontSize: '1rem' }}>{faq.q}</summary>
                                <p style={{ color: 'var(--ink-500)', marginTop: '0.75rem', lineHeight: '1.7' }}>{faq.a}</p>
                            </details>
                        ))}
                    </div>
                    <p className="faq-guide-link">
                        <Link to="/buying-guide">
                            El proceso completo para el comprador no residente: NIE, notaría, impuestos y plazos
                        </Link>
                    </p>
                </div>

                {/* RELATED PROPERTIES SECTION */}
                <div className="related-properties" style={{ marginTop: '5rem', borderTop: '1px solid var(--border)', paddingTop: '4rem' }}>
                    <h2 style={{ fontSize: '1.75rem', marginBottom: '2rem', color: 'var(--ink-800)' }}>Más inmuebles en {property.province}</h2>
                    <div className="related-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '2rem' }}>
                        {properties
                            .filter(p => p.province === property.province && p.id !== property.id)
                            .slice(0, 3)
                            .map(related => (
                                <Link key={related.id} to={generatePropertyPath(related)} className="related-card" style={{ textDecoration: 'none', color: 'inherit' }}>
                                    <div style={{ borderRadius: '0.75rem', overflow: 'hidden', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)', background: '#fff', transition: 'transform 0.2s' }}>
                                        <img
                                            src={getOptimizedImageUrl(related.image, { width: 400, height: 260, resize: 'cover' })}
                                            alt={related.title}
                                            width="400"
                                            height="260"
                                            loading="lazy"
                                            decoding="async"
                                            style={{ width: '100%', height: '200px', objectFit: 'cover' }}
                                        />
                                        <div style={{ padding: '1.25rem' }}>
                                            <h4 style={{ fontSize: '1.125rem', marginBottom: '0.5rem', color: 'var(--ink-800)' }}>{related.title}</h4>
                                            <div style={{ fontSize: '0.875rem', color: 'var(--ink-500)', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                                                <MapPin size={14} /> {related.city}
                                            </div>
                                            <div style={{ marginTop: '1rem', fontWeight: '700', color: 'var(--gold-ink)' }}>
                                                {related.price_on_demand ? "Consultar Precio" : `€${related.price?.toLocaleString()}`}
                                            </div>
                                        </div>
                                    </div>
                                </Link>
                            ))}
                    </div>
                </div>
            </div>
            {/* Lightbox Overlay */}
            {showLightbox && (
                <div
                    className="lightbox-overlay"
                    role="dialog"
                    aria-modal="true"
                    aria-label={`${property.title} — full screen photo`}
                    onClick={() => setShowLightbox(false)}
                >
                    <img
                        className="lightbox-image"
                        src={getOptimizedImageUrl(displayImages[activeImage]?.url, { width: 1600, quality: 90 })}
                        alt={imageAlt(displayImages[activeImage], activeImage)}
                        onClick={(event) => event.stopPropagation()}
                    />
                    <button
                        ref={lightboxCloseRef}
                        className="lightbox-close"
                        onClick={() => setShowLightbox(false)}
                    >
                        <X size={24} /> Close
                    </button>
                </div>
            )}
        </div>
    );
};

export default PropertyDetail;
