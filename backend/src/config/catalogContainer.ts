import type {CatalogRepository} from '../modules/catalog/application/ports/CatalogRepository.js';
import {MemoryCatalogRepository} from '../modules/catalog/infrastructure/persistence/MemoryCatalogRepository.js';
import {PrismaCatalogRepository} from '../modules/catalog/infrastructure/persistence/PrismaCatalogRepository.js';
// COMPOSICIÓN: aquí se decide qué adaptador concreta el puerto CatalogRepository.
// El resto de la aplicación no necesita conocer si los datos están en PostgreSQL o memoria.
let instance:CatalogRepository|undefined;
export function catalogRepository():CatalogRepository {
 if(instance)return instance;
 // PERSISTENCE=memory para demostración; por defecto se usa Prisma/PostgreSQL.
 const mode=process.env.PERSISTENCE??'prisma';
 // La instancia se reutiliza mientras vive este proceso del backend.
 if(mode==='memory') return (instance=new MemoryCatalogRepository());
 if(mode==='prisma'){
  const url=process.env.DATABASE_URL;
  if(!url)throw new Error('DATABASE_URL no está configurada.');
  return (instance=new PrismaCatalogRepository(url));
 }
 throw new Error(`PERSISTENCE inválido: ${mode}`);
}
