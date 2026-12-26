import * as THREE from 'three';
import { GLTFLoader, GLTF } from 'three/addons/loaders/GLTFLoader.js';

/**
 * Optional external GLB/GLTF asset loader for dropping in custom Blender/glTF
 * assets at `/public/assets/models/<name>.glb` without altering core game logic.
 * By default, the game uses its built-in procedural PBR models so zero 404s occur.
 */
export interface OptionalExternalAssetsConfig {
  characterGlbPath?: string;
  bmwGlbPath?: string;
  mercedesGlbPath?: string;
}

export class GameAssetLoader {
  private gltfLoader = new GLTFLoader();
  private cache = new Map<string, GLTF>();

  public async loadGltfOptional(url?: string): Promise<GLTF | null> {
    if (!url) return null;
    if (this.cache.has(url)) return this.cache.get(url)!;
    try {
      const gltf = await this.gltfLoader.loadAsync(url);
      gltf.scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });
      this.cache.set(url, gltf);
      return gltf;
    } catch {
      return null;
    }
  }

  public dispose(): void {
    this.cache.clear();
  }
}
