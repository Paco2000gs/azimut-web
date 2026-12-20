import React from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Bed, Bath, Maximize } from 'lucide-react';
import { generatePropertyPath } from '../utils/slugify';
import { getOptimizedImageUrl } from '../utils/imageOptimizer';
import ShortlistButton from './ShortlistButton';
import '../styles/PropertyCard.css';

const PropertyCard = ({ property }) => {
    const propertyPath = generatePropertyPath(property);
    const imgUrl = property.image || property.property_media?.find(m => m.type === 'image')?.url || '';
    const specs = [
        property.bedrooms > 0 && `${property.bedrooms} bed`,
        property.area > 0 && `${Number(property.area).toLocaleString()} m²`,
    ].filter(Boolean).join(', ');
    const altText = `${property.type} in ${property.city}${specs ? ` — ${specs}` : ''}`;

    return (
        <Link to={propertyPath} className="property-card">
            <div className="card-image">
                <img
                    src={getOptimizedImageUrl(imgUrl, { width: 400, height: 300, resize: 'cover' })}
                    srcSet={`${getOptimizedImageUrl(imgUrl, { width: 400, height: 300, resize: 'cover' })} 400w, ${getOptimizedImageUrl(imgUrl, { width: 800, height: 600, resize: 'cover' })} 800w`}
                    sizes="(max-width: 768px) 100vw, 400px"
                    alt={altText}
                    width={400}
                    height={300}
                    loading="lazy"
                />
                <ShortlistButton property={property} />
                <span className="card-tag">{property.type}</span>
                <span className="card-price">
                    {property.price_on_demand ? "Price On Demand" : `€${property.price.toLocaleString()}`}
                </span>
            </div>
            <div className="card-content">
                <h3 className="card-title">{property.title}</h3>
                <div className="card-location">
                    <MapPin size={14} />
                    <span>{property.location}</span>
                </div>
                <div className="card-features">
                    {property.bedrooms > 0 && (
                        <div className="feature">
                            <Bed size={16} />
                            <span>{property.bedrooms}</span>
                        </div>
                    )}
                    {property.bathrooms > 0 && (
                        <div className="feature">
                            <Bath size={16} />
                            <span>{property.bathrooms}</span>
                        </div>
                    )}
                    {property.area > 0 && (
                        <div className="feature">
                            <Maximize size={16} />
                            <span>{Number(property.area).toLocaleString()} m²</span>
                        </div>
                    )}
                </div>
            </div>
        </Link>
    );
};

export default PropertyCard;
