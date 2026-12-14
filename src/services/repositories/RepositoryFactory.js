/**
 * Factory for creating and managing EventInterpretationRepository instances.
 * Provides a central registry for switching between storage backends.
 */

import { IndexedDBRepository } from "./IndexedDBRepository";
import { RemoteRepository } from "./RemoteRepository";
import { DynamoDBRepository } from "./DynamoDBRepository";

export const REPOSITORY_TYPES = {
  INDEXED_DB: "indexeddb",
  REMOTE: "remote",
  DYNAMODB: "dynamodb",
};

class RepositoryFactory {
  constructor() {
    this._instances = new Map();
    this._creators = new Map();
    this._activeType = REPOSITORY_TYPES.INDEXED_DB;
  }

  /**
   * Register a storage backend. A backend module calls this with its own type
   * name and a function that builds the repository from a config object, so
   * backends can be added or replaced without editing this factory.
   */
  register(type, creator) {
    this._creators.set(String(type).toLowerCase(), creator);
    this.clearInstances();
  }

  isRegistered(type) {
    return this._creators.has(String(type).toLowerCase());
  }

  setActiveType(type) {
    if (!this.isRegistered(type)) {
      throw new Error(`Invalid repository type: ${type}`);
    }
    this._activeType = type;
  }

  getActiveType() {
    return this._activeType;
  }

  _mapAuditLoggingRepoToType(auditLoggingRepo) {
    if (!auditLoggingRepo) return null;
    
    const repoString = String(auditLoggingRepo).toLowerCase();
    if (this.isRegistered(repoString)) return repoString;

    console.warn(`Unknown auditLoggingRepo value: ${auditLoggingRepo}, defaulting to IndexedDB`);
    return REPOSITORY_TYPES.INDEXED_DB;
  }

  create(type = null, config = {}) {
    const repoType = type || this._activeType;

    const creator = this._creators.get(String(repoType).toLowerCase());
    if (!creator) {
      throw new Error(`Unknown repository type: ${repoType}`);
    }
    return creator(config);
  }

  getInstance(type = null, config = {}) {
    const repoType = type || this._activeType;
    const cacheKey = `${repoType}::${JSON.stringify(config)}`;

    if (!this._instances.has(cacheKey)) {
      this._instances.set(cacheKey, this.create(repoType, config));
    }

    return this._instances.get(cacheKey);
  }

  getActiveRepository(config = {}) {
    const dataset = config.dataset || config;
    const auditLoggingRepo = dataset?.auditLoggingRepo;
    
    if (auditLoggingRepo) {
      const repoType = this._mapAuditLoggingRepoToType(auditLoggingRepo);
      return this.getInstance(repoType, config);
    }
    
    return this.getInstance(this._activeType, config);
  }

  clearInstances() {
    this._instances.clear();
  }
}

export const repositoryFactory = new RepositoryFactory();

repositoryFactory.register(
  REPOSITORY_TYPES.INDEXED_DB,
  () => new IndexedDBRepository()
);
repositoryFactory.register(
  REPOSITORY_TYPES.REMOTE,
  (config) => new RemoteRepository(config)
);
repositoryFactory.register(
  REPOSITORY_TYPES.DYNAMODB,
  (config) => new DynamoDBRepository(config)
);

export function registerRepository(type, creator) {
  repositoryFactory.register(type, creator);
}

export function getRepository(type = null, config = {}) {
  return repositoryFactory.getInstance(type, config);
}

export function getActiveRepository(config = {}) {
  return repositoryFactory.getActiveRepository(config);
}
