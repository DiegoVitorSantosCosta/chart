import { signal } from "@angular/core";

   export const  viewportSize = signal<{ width: number; height: number }>({
       width: 500,
       height: 500
   });