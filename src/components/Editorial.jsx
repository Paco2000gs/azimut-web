import React from 'react';
import { Link } from 'react-router-dom';

export function Editorial({ page, form = false }) {
    return <section className="container estate-guide" data-contact-cta-hide="" style={{paddingBlock:'2rem', maxWidth:'960px'}}>
        {page.sections.map(([title,text]) => (
            <section key={title} lang={title.startsWith('Country property') ? 'en' : undefined}>
                <h2>{title}</h2><p>{text}</p>
            </section>
        ))}
        <ul>{page.links.map(([to,label]) => <li key={to}><Link to={to}>{label}</Link></li>)}</ul>
        {form ? <a href="#consulta-ficha" className="btn">{page.cta}</a>
              : <Link to="/contact" className="btn">{page.cta}</Link>}
    </section>;
}
