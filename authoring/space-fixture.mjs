import {projectDirectory} from '../resources/static/archistudio/project-directory.js';
import {packModels} from '../resources/static/archistudio/model-archive.js';
import {zipProject} from './project-zip.js';

export async function openSpace(page,sheets){
  const {manifest,files}=projectDirectory({project:crypto.randomUUID(),name:'Test',models:packModels(sheets),documents:{revision:0,data:{}}});
  await page.locator('#project-file').setInputFiles({name:'Test.zip',mimeType:'application/zip',buffer:Buffer.from(zipProject('space.json',manifest,files))});
}
