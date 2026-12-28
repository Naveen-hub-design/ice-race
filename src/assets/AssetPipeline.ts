import type * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { ENGINE_CONFIG } from '@/config/engineConfig';
import type { Disposable } from '@/core/Disposable';
import { EngineError } from '@/core/errors';
import type { Logger } from '@/core/Logger';

export interface AssetLoadOptions {
  onProgress?: (progress: number) => void;
}

/**
 * Configures Three.js GLTF/GLB loading with Meshopt geometry decoding and
 * KTX2/Basis Universal compressed texture support for M2+ vehicle and world assets.
 */
export class AssetPipeline implements Disposable {
  private readonly gltfLoader: GLTFLoader;
  private readonly ktx2Loader: KTX2Loader;
  private readonly logger: Logger;
  private disposed = false;

  constructor(renderer: THREE.WebGLRenderer, logger: Logger) {
    this.logger = logger;
    this.ktx2Loader = new KTX2Loader();
    this.ktx2Loader.setTranscoderPath(ENGINE_CONFIG.assets.ktx2TranscoderPath);
    this.ktx2Loader.detectSupport(renderer);

    this.gltfLoader = new GLTFLoader();
    this.gltfLoader.setMeshoptDecoder(MeshoptDecoder);
    this.gltfLoader.setKTX2Loader(this.ktx2Loader);
  }

  public async loadGltf(url: string, options?: AssetLoadOptions): Promise<GLTF> {
    if (this.disposed) {
      throw new EngineError('ASSET_LOAD_FAILED', 'Cannot load asset after AssetPipeline disposal.');
    }

    try {
      const gltf = await new Promise<GLTF>((resolve, reject) => {
        this.gltfLoader.load(
          url,
          (result) => resolve(result),
          (event) => {
            if (event.total > 0 && options?.onProgress) {
              options.onProgress(event.loaded / event.total);
            }
          },
          (error) => reject(error),
        );
      });
      this.logger.info('AssetPipeline', `Loaded GLTF asset: ${url}`);
      return gltf;
    } catch (error) {
      throw new EngineError(
        'ASSET_LOAD_FAILED',
        `Failed to load GLTF asset "${url}".`,
        { cause: error, detail: error instanceof Error ? error.message : String(error) },
      );
    }
  }

  public getConfiguredDecoders(): { meshopt: boolean; ktx2: boolean } {
    return { meshopt: true, ktx2: true };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.ktx2Loader.dispose();
  }
}
