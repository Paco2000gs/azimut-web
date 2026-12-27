import guides from '../components/editorial.json';
import { Editorial } from '../components/Editorial';
import React, { useEffect, useMemo } from 'react';
import { useParams, Link, useNavigate, useLocation } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { ArrowLeft, Calendar, Clock } from 'lucide-react';
import { useBlog } from '../context/BlogContext';
import { generateBlogSlug, extractBlogId } from '../utils/slugify';
import { formatBlogContent, calculateReadingTime } from '../utils/formatBlogContent';
import SEO from '../components/SEO';
import { detectLang } from '../utils/detectLang';
import { stripLeadingTitle } from '../utils/stripLeadingTitle';
import '../styles/Blog.css';

const UI_COPY = {
    es: { back: 'Volver al blog', minutes: 'min de lectura', locale: 'es-ES' },
    en: { back: 'Back to the blog', minutes: 'min read', locale: 'en-GB' },
};

// Zone pages an article links to when it talks about the zone (SEO report
// 21/11/2026: the Marbella and Sotogrande pages had no links from the blog).
// Each article links the page in its own language.
const ZONE_PAGES = [
    {
        re: /marbella|golden triangle/i,
        es: { to: '/es/villas-de-lujo-marbella', label: 'Villas de lujo en Marbella' },
        en: { to: '/villas-marbella', label: 'Luxury villas in Marbella' },
    },
    {
        re: /sotogrande/i,
        es: { to: '/es/mansiones-sotogrande', label: 'Mansiones y villas de lujo en Sotogrande' },
        en: { to: '/mansions-sotogrande', label: 'Mansions and villas for sale in Sotogrande' },
    },
];

const BlogPost = () => {
    const { id: urlParam } = useParams();
    const navigate = useNavigate();
    const { pathname } = useLocation();
    const { getPostById, loading, posts } = useBlog();

    const postId = extractBlogId(urlParam);
    const post = !loading && postId ? getPostById(postId) : null;

    // Internal links to other articles. Six articles were discovered but not
    // crawled in Search Console (22/10/2026) because nothing linked to them; each
    // article now points at its most recent neighbours.
    const related = useMemo(() => {
        if (!post) return [];
        return posts.filter(p => p.id !== post.id).slice(0, 3);
    }, [posts, post]);

    // Procesar contenido automáticamente: texto plano → HTML estructurado
    const formattedContent = useMemo(() => {
        if (!post?.content) return '';
        return formatBlogContent(stripLeadingTitle(post.content, post.title));
    }, [post?.content, post?.title]);

    // Calcular tiempo de lectura real basado en el contenido
    const readingTime = useMemo(() => {
        if (!post?.content) return 1;
        return calculateReadingTime(post.content);
    }, [post?.content]);

    useEffect(() => {
        window.scrollTo(0, 0);
    }, [urlParam]);

    // Redirect old numeric URLs or wrong slugs to canonical slug
    useEffect(() => {
        if (post) {
            const canonicalSlug = generateBlogSlug(post);
            if (urlParam !== canonicalSlug) {
                navigate(`/blog/${canonicalSlug}`, { replace: true });
            }
        }
    }, [post, urlParam, navigate]);

    if (loading) return <div className="loading-screen"><div className="spinner"></div></div>;

    // Same reasoning as the not-found branch in PropertyDetail: BlogContext also
    // swallows a failed query and leaves `posts` empty, so this renders on a network
    // failure as well as on a genuinely missing article. Declaring noindex plus a
    // home-page canonical here would let one bad fetch inside Googlebot's renderer
    // undo the prerendered tags for an article that is perfectly fine.
    if (!post) {
        return (
            <div className="page blog-post-page">
                <SEO title="Artículo no encontrado" url={pathname} lang="es" />
                <div className="container" style={{ textAlign: 'center', padding: '100px 0' }}>
                    <h2>Artículo no encontrado</h2>
                    <Link to="/blog" className="btn">Volver al blog</Link>
                </div>
            </div>
        );
    }

    const guide = guides['/blog/' + generateBlogSlug(post)];
    const heroImage = guide ? '/inmuebles/DE0666-1.jpg' : post.image;
    const socialImage = guide ? 'https://www.azimutproperty.com' + heroImage : heroImage;
    const postLang = guide ? 'en' : detectLang(`${post.title} ${post.excerpt || ''}`);
    const zonePages = ZONE_PAGES
        .filter(z => z.re.test(`${post.title} ${post.excerpt || ''} ${post.content || ''}`))
        .map(z => z[postLang] || z.es);
    const copy = UI_COPY[postLang] || UI_COPY.es;

    return (
        <div className="page blog-post-page">
            <SEO
                title={guide?.title || post.title}
                description={guide?.desc || post.excerpt}
                image={socialImage}
                url={`/blog/${generateBlogSlug(post)}`}
                type="article"
                lang={postLang}
            />
            <Helmet>
                <script type="application/ld+json">
                    {JSON.stringify({
                        "@context": "https://schema.org",
                        "@type": "BlogPosting",
                        "headline": guide?.h1 || post.title,
                        "image": [socialImage],
                        "datePublished": post.published_at,
                        "dateModified": post.published_at,
                        "author": {
                            "@type": "Person",
                            "name": post.author || "Azimut Property",
                            "worksFor": {
                                "@type": "RealEstateAgent",
                                "@id": "https://www.azimutproperty.com/#organization"
                            }
                        },
                        "publisher": {
                            "@type": "Organization",
                            "@id": "https://www.azimutproperty.com/#organization",
                            "name": "Azimut Property",
                            "logo": {
                                "@type": "ImageObject",
                                "url": "https://www.azimutproperty.com/azimut-logo-gold.png"
                            }
                        },
                        "description": post.excerpt,
                        "mainEntityOfPage": {
                            "@type": "WebPage",
                            "@id": `https://www.azimutproperty.com/blog/${generateBlogSlug(post)}`
                        }
                    })}
                </script>
                <script type="application/ld+json">
                    {JSON.stringify({
                        "@context": "https://schema.org",
                        "@type": "BreadcrumbList",
                        "itemListElement": [
                            { "@type": "ListItem", "position": 1, "name": "Home", "item": "https://www.azimutproperty.com/" },
                            { "@type": "ListItem", "position": 2, "name": "Journal", "item": "https://www.azimutproperty.com/blog" },
                            { "@type": "ListItem", "position": 3, "name": post.title, "item": `https://www.azimutproperty.com/blog/${generateBlogSlug(post)}` }
                        ]
                    })}
                </script>
            </Helmet>

            {/* Hero del artículo */}
            <div className="blog-post-hero" style={{ backgroundImage: `url(${heroImage || '/media/placeholder.svg'})` }}>
                <div className="overlay"></div>
                <div className="container">
                    <Link to="/blog" className="back-link"><ArrowLeft size={20} aria-hidden="true" /> {copy.back}</Link>
                    <h1 lang={postLang}>{guide?.h1 || post.title}</h1>
                    <div className="post-meta">
                        <span>
                            <Calendar size={16} aria-hidden="true" />{' '}
                            <time dateTime={post.published_at}>
                                {new Date(post.published_at).toLocaleDateString(copy.locale, { day: 'numeric', month: 'long', year: 'numeric' })}
                            </time>
                        </span>
                        <span><Clock size={16} aria-hidden="true" /> {readingTime} {copy.minutes}</span>
                    </div>
                </div>
            </div>

            {/* Contenido del artículo — renderizado estructurado */}
            <article className="container blog-post-content">
                {guide && <><p>{guide.lead}</p><Editorial page={guide} /></>}
                <div
                    lang={postLang}
                    className="content-wrapper article-body"
                    dangerouslySetInnerHTML={{ __html: formattedContent }}
                />

                {zonePages.length > 0 && (
                    <nav className="related-posts" aria-labelledby="zone-pages-title">
                        <h2 id="zone-pages-title">{postLang === 'en' ? 'Properties in the area' : 'Propiedades en la zona'}</h2>
                        <ul>
                            {zonePages.map(z => (
                                <li key={z.to}>
                                    <Link to={z.to}>{z.label}</Link>
                                </li>
                            ))}
                        </ul>
                    </nav>
                )}

                {related.length > 0 && (
                    <nav className="related-posts" aria-label="Artículos relacionados">
                        <h2>Artículos relacionados</h2>
                        <ul>
                            {related.map(r => (
                                <li key={r.id}>
                                    <Link to={`/blog/${generateBlogSlug(r)}`}>{r.title}</Link>
                                </li>
                            ))}
                        </ul>
                    </nav>
                )}

                <div className="post-footer">
                    <Link to="/blog" className="btn btn-outline">Leer más artículos</Link>
                </div>
            </article>
        </div>
    );
};

export default BlogPost;
