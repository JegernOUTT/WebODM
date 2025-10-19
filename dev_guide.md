Extending WebODM for Propeller-Style Project Management
WebODM is an open-source drone mapping platform that currently organizes work into Projects and Tasks, where each task is a photogrammetry processing job producing outputs (orthophotos, DEMs, etc.)
edis.ifas.ufl.edu
. In its default state, WebODM lacks advanced project management features found in commercial platforms like Propeller Aero. Propeller’s cloud platform focuses on managing multiple survey datasets (maps over time), design surfaces (planned grades), and persistent measurement tools within a project. To make WebODM comparable to Propeller Aero in project management, we need to enhance WebODM’s backend data models and logic. This includes supporting multiple Surveys per project, incorporating Design surfaces, enabling surface comparisons, and storing measurement objects persistently. Below, we outline the proposed improvements to WebODM’s database schema and backend to achieve these goals.
Current WebODM Structure and Limitations
In WebODM, a Project is essentially a container for processing tasks
edis.ifas.ufl.edu
. Each Task represents a single mapping job (a set of images processed into geospatial outputs). While you can create multiple tasks under a project (simulating multiple surveys), the platform does not inherently treat them as chronological surveys or allow direct comparisons beyond basic map overlay. Additionally, WebODM’s measurement tools (distance, area, volume) are ephemeral – they display results on the map but are not saved to the project’s data. If you leave or refresh the map view, those measurements are lost, indicating that measurements are not stateful in the current system. Limitations in the current model:
No explicit “Survey” entity: WebODM doesn’t distinguish between a processing task and a survey event. There’s no built-in notion of survey chronology or metadata (e.g. survey date, surveyor, conditions).
No support for design surfaces: You cannot upload a planned design surface (e.g. a final grade CAD model or reference DEM) into a project for comparison; WebODM only handles processed outputs from images.
Transient measurements: Measurements (polygons, polylines for volume/area) are not stored in the database, so they cannot be revisited or shared once the session ends.
Limited comparison tools: Other than visually overlaying layers (e.g. using side-by-side or opacity slider in WebODM Lightning
docs.webodm.net
), there is no mechanism to compute volume differences or cut/fill between two surfaces within WebODM.
These limitations prevent WebODM from providing the rich project overview and progress tracking that Propeller Aero offers.
Propeller Aero’s Project Management Features
Propeller Aero’s platform is designed for construction and earthwork project management, emphasizing frequent surveys and design comparisons. In Propeller, a project (worksite) contains multiple survey datasets (each from a different date or stage) as well as one or more design surfaces (planned terrains or final grade models). The platform allows users to compare any two surfaces (survey vs survey, survey vs design, or design vs design) and to compute volumes (cut/fill) and other metrics between them
help.propelleraero.com
propelleraero.com
. Crucially, Propeller treats measurements as persistent project data: users can draw a polygon or line and save it as a measurement, which remains available for future reference and can be used to track progress over time. Some key features of Propeller’s approach that we aim to emulate:
Multiple Surveys per Project: Propeller encourages regular drone surveys and stores each as a separate dataset in the project. This enables a timeline of site progress. Users can keep track of the site with multiple drone surveys and see changes over time
help.propelleraero.com
.
Design Surfaces: Users can upload design files (e.g. surface models from CAD). These serve as a baseline or target state for comparison. Propeller allows marking one design as the active design baseline, and comparisons can be made between the actual surveys and the design to check progress or conformance
help.propelleraero.com
help.propelleraero.com
.
Surface Comparison & Cut/Fill Analysis: The platform provides tools like Surface-to-Surface (survey vs survey), Surface-to-Design (survey vs design), and even Design-to-Design comparisons
propelleraero.com
propelleraero.com
. This yields quantitative cut/fill values, progress tracking, and color-coded difference maps to see where material must be added or removed. For example, Propeller’s Surface Comparison tool can directly compare a survey against the previous survey or against the design within the platform
help.propelleraero.com
help.propelleraero.com
.
Persistent Measurement Objects: Measurements in Propeller (e.g. a drawn polygon for a stockpile or a grade check) are saved to the project. Each measurement object stores its geometry and computed metrics (area, volume, etc.) and can be revisited or edited later. Propeller even allows templated measurements and automatic updates (e.g. reusing the same polygon on each new survey to track volume changes over time)
help.propelleraero.com
help.propelleraero.com
. This ensures that important measurements (like a particular stockpile volume or excavation pit) remain available as the project progresses.
By leveraging these features, Propeller’s platform gives a comprehensive view of project status. For instance, users can monitor earthwork progress by comparing successive surveys or comparing a survey to the design surface
help.propelleraero.com
, and verify how closely the current state matches the intended design (design conformance)
help.propelleraero.com
. Our goal is to bring similar capabilities into WebODM’s open-source environment.
Proposed Database Model Extensions
To extend WebODM’s backend for these features, we propose introducing new data models (or extending existing ones) for Surveys, Designs, and Measurements, along with establishing relationships between them and existing Projects/Tasks. Below are the key model changes:
Project: The Project model already exists (grouping tasks). We will extend it to relate to the new Survey, Design, and Measurement models:
Fields: (Existing: name, description, etc. – likely unchanged.)
Relationships: Project -> Survey (one-to-many), Project -> Design (one-to-many), Project -> Measurement (one-to-many).
Survey: This is a new model representing a specific survey instance (e.g. a drone flight on a certain date yielding a map).
Fields: id, project_id (foreign key to Project), name (descriptive name, e.g. “June 2025 Survey”), date (date of the survey), and possibly description or other metadata (pilot name, etc. if needed).
Relationship to data: Each Survey is associated with the geospatial datasets produced from that survey. Since WebODM tasks produce the actual data, we need to link Survey to the Task(s) that hold the outputs. This could be:
One-to-one to Task: If each survey corresponds to one processing task (likely the case if one flight = one ODM task). In this case, add a task_id foreign key in Survey linking to the processed task results (orthophoto, DSM, etc.).
One-to-many to Task: If multiple processing runs can be associated (e.g., if you reprocess the same images with different settings or do sub-area processing). One Survey could link to multiple tasks, with perhaps one marked as “primary result.” This is more complex and might not be needed initially.
The Survey model essentially abstracts the ODM Task into a higher-level concept of a dated survey event. It allows adding domain-specific metadata and easier referencing when doing comparisons (e.g., “Survey A vs Survey B” rather than low-level task IDs).
Design: A new model representing a design surface or plan for the project.
Fields: id, project_id (FK to Project), name (e.g. “Final Design Grade” or “Phase 1 Design”), possibly type or format, and a reference to the actual design data file.
Design Data: The design surface could be stored as an uploaded file (e.g. a GeoTIFF DSM, a LandXML or DXF surface, etc.). We might store a file path or use a storage backend to hold the design model. For simplicity, one could require the design to be uploaded as a raster (GeoTIFF DEM) matching the project’s coordinate system, since that would simplify comparisons. Alternatively, if vector formats (triangulated surfaces) are allowed, the system would need to rasterize or otherwise sample them to compare with raster surveys.
Additional fields might include a date_uploaded or version (if multiple designs, or to mark updates). We could also include a boolean active flag to denote which design is the current baseline for cut/fill comparisons (mirroring Propeller’s concept of an “active design layer”
help.propelleraero.com
).
Measurement: A new model to store user-created measurement objects (polygons, polylines, points) and their results.
Fields: Key fields would include:
id, project_id (FK to Project – measurements are generally tied to a project).
name or label (e.g. “Stockpile 7 volume” or “Trench A length”).
type (enum or flags for measurement type: e.g. distance, area, volume, elevation profile, etc. Volume measurements might further be classified into sub-types like “cut/fill” vs “stockpile”, etc.).
geometry (the drawn geometry of the measurement – likely a polygon for area/volume, a line for distance or cross-section, or a point for maybe point elevation checks. This could be stored as a GeoJSON or WKT string, or using a spatial column if PostGIS is available. Storing coordinates enables re-projecting or displaying the measurement on the map later.)
Measurement Results: Depending on type, we store relevant numeric results. For a distance, store length; for an area, store area (horizontal 2D area and/or surface area if on 3D terrain); for volume, store volume values. Volume measurements specifically might include separate cut and fill volumes (if comparing two surfaces) and net volume. These values are computed when the measurement is created.
Surface references: To support surface comparisons, a volume measurement often involves two surfaces (e.g. current survey vs previous survey, or survey vs design). We should store which surfaces were used in the comparison. This could be:
from_surface and to_surface fields referencing either a Survey or Design. For example, from_surface_type (survey/design), from_surface_id, and similarly for to_surface. Alternatively, if we introduce a unified surface abstraction (see below), these could simply be surface_id_from and surface_id_to pointing to a generic Surface table.
If the measurement is a simple single-surface volume (like a stockpile volume relative to a base plane or custom base elevation), then to_surface might be null or indicate a baseline (some volume tools allow using an average surrounding elevation as a base).
created_at (timestamp) and maybe updated_at for record-keeping.
Relationships: Measurement belongs to a Project. It may also need to reference surveys/designs as above. We could create a polymorphic relationship or a single Surface reference if we unify surveys and designs (discussed next).
(Optional) Surface abstraction: To simplify referencing and comparisons, we could create a model or at least a concept of a generic Surface that can represent either a Survey result or a Design. This might not be an actual separate table, but conceptually:
A Surface has data (e.g. a heightmap/DEM) and metadata. Surveys produce surfaces (DEM/orthophoto) via tasks; designs provide surfaces via upload.
If we made a Surface table, it could have fields: id, project_id, type (survey/design), name, task_id or file reference, date. In essence, it could combine the Survey and Design tables into one. Each Survey entry would correspond to a Surface of type "survey" and each Design to type "design".
The benefit: a unified surface table allows a single foreign key in Measurement for “surface_from” and “surface_to”. The downside is having overlapping info with tasks and needing to handle two types in one table. It may simplify queries for all surfaces in a project (for listing all surveys and designs together).
This approach is optional; we can also keep Survey and Design separate and handle logic to retrieve their surfaces for computations.
The relationships can be summarized as:
Project – has many → Survey (each Survey links to one Task output)
Project – has many → Design
Project – has many → Measurement
Survey – belongs to → Project; possibly has one → Task (or one-to-many tasks)
Design – belongs to → Project
Measurement – belongs to → Project; and optionally references 0,1 or 2 surfaces (surveys/designs) depending on type.
With these models in place, the backend can cleanly store the new entities. The UI layer is not our focus here, but these models would allow building interfaces where a user can create a project, add multiple surveys (e.g. import images for each survey date), upload design files, and perform measurements that persist.
Managing Surveys and Designs in WebODM
With the new data models, here’s how managing surveys and designs could work in practice (from a backend perspective):
Creating/Adding a Survey: A user captures drone images for a site on a given date and wants to process them in WebODM. Instead of just creating a raw task under a project, they create a new Survey under the project (specifying name/date). When they upload images and run processing, the system either:
Automatically creates an ODM Task for that survey and links it (the Survey’s task_id is set once processing starts or finishes).
Or the user first creates the Task (as today) and then “assigns” or wraps it into a new Survey record.
The end result is that each survey’s outputs (orthophotos, DSMs, etc.) are associated with that Survey entry. We should ensure consistency like coordinate systems and datum across surveys in the same project (probably they will use the same projection if the area is the same, often UTM or WGS84) to make comparisons valid.
Adding a Design Surface: The user can upload a design surface file through a new endpoint or interface. In the backend, we create a Design record under the project, store the file, and possibly process it:
If the design is in a vector or CAD format (DXF, LandXML), we might convert it to a raster DEM or TIN that can be used for comparison calculations. This could be done using tools like GDAL (for rasterizing vectors) or by requiring the design to be provided as a raster DSM.
If multiple designs are uploaded (different phases or revised plans), each gets its own Design entry. The user might mark one as the current plan (we can use an active flag or simply let them choose during measurement which design to compare against).
The design surfaces should be aligned in coordinate space with the survey data. Typically, a design would be created in the site’s coordinate system, but the system might need to support translations or ensure the vertical datum matches (to avoid biases in cut/fill calculations).
Data Storage for Surfaces: For each Survey or Design, the actual surface (elevation model) needs to be accessible for analysis. In WebODM, a Task generates a DSM (Digital Surface Model) or DTM. We should store a reference to where that raster is (file path or in the database as an artifact reference). Similarly, for a Design, we store the path to its DEM file. This way, when we want to perform comparisons or measurements, the backend can load the appropriate raster files.
By structuring surveys and designs as first-class entities, the backend can support queries like “list all surveys in this project” (to present a timeline or to let the user choose two to compare), or “get the active design for this project,” etc. The Project becomes a true umbrella for everything: multiple surveys over time plus any reference designs.
Implementing Persistent Measurements and Comparisons
Perhaps the most significant backend change is enabling persistent measurement objects that can compute and store values like volumes by comparing surfaces. Here’s how we can implement measurements and surface comparisons step by step:
Measurement Creation Workflow: When a user draws a measurement (say a polygon for volume) on the map, instead of just calculating on-the-fly and discarding it, the backend should have an API to submit that measurement geometry and parameters. For example, the user selects a measurement type “Cut/Fill to Design” and draws a polygon over an area of interest:
The frontend sends the polygon coordinates and the chosen surfaces (e.g. Survey from Date X and the Design surface) to the backend API.
The backend creates a new Measurement record in the database with type = Volume (CutFill), stores the geometry, and references the selected survey and design (e.g. from_surface = SurveyID, to_surface = DesignID).
The backend then performs the volume calculation: it will load the DSM of the chosen survey and the DSM of the design within the area of the polygon. It subtracts the two surfaces to compute volume difference. Specifically, for each pixel in the polygon area, calculate elevation_diff = (design_elev – survey_elev) (or vice-versa depending on cut vs fill interpretation). Sum positive differences as fill, negative as cut, multiply by pixel area to get volumes. The result: e.g. Cut = 500 m³, Fill = 200 m³, Net = -300 m³ (negative net means 300 cubic meters have been removed relative to design).
These volume results are then stored in the Measurement record (e.g. cut_volume, fill_volume, net_volume fields).
The measurement (with its ID and results) is returned to the frontend for display. Now it’s saved – if the user closes and reopens the project, the measurement and its data persist.
The same concept applies for simpler measurements: a distance measurement would just compute the line length (taking into account the map projection) and store that value; an area measurement would compute the polygon area (potentially both 2D area and 3D surface area if needed, using the DSM for 3D area) and store it.
Reusing and Editing Measurements: Because measurements are stored, users could edit them later. For instance, if a user wants to update a stockpile measurement polygon to refine its shape, the backend could fetch the Measurement record, update the geometry, recalc the volume, and save the new values. Persistent IDs allow for tracking changes or even time-series if we allow copying the same polygon to different surveys.
Surface Comparison Tools: To facilitate comparisons similar to Propeller’s, the backend can provide utility functions:
Compare two surveys: Given two Survey IDs (for dates A and B) and a polygon, compute cut/fill between Survey A’s DSM and Survey B’s DSM within that polygon. This addresses “progress between surveys” (e.g., how much was excavated between last month and this month in that area)
help.propelleraero.com
.
Compare survey to design: Given a Survey ID and a Design ID (plus polygon), compute cut/fill between the survey’s DSM and the design surface
help.propelleraero.com
. This shows how much more to cut or fill to reach the design grade in that area (design conformance check
help.propelleraero.com
).
Compare design to design: This is more niche (Propeller added it for pre-bid or phased design changes
propelleraero.com
). It would take two Design surfaces and compute differences. This might be lower priority unless users want to compare two plan versions (perhaps less common in WebODM context).
Simple volume (stockpile): Compute volume of a pile within a single survey by comparing that area’s surface to a flat reference base or an interpolated edge. We could implement a “base plane” method: e.g., use the polygon boundary elevations to interpolate a base, and subtract the surface down to that base (this is how stockpile volumes are usually measured if no second surface is given). Alternatively, allow the user to specify a baseline elevation or use an earlier survey as the base.
The results of these comparisons are saved in Measurement objects. Each measurement can effectively capture one comparison scenario (including which surfaces were involved). In Propeller, for example, a Cut/Fill to Design measurement is tied to whichever design was active at creation
help.propelleraero.com
 – if a new design becomes active, one would create a new measurement or update it.
Data Processing Considerations: Performing these calculations will require some geospatial processing in the backend. We might leverage libraries like GDAL or NumPy for raster math, or OpenDroneMap’s existing tools:
If WebODM already can compute volumes for a single DSM via its UI (it does so in the 3D view for a polygon, likely by projecting to a base plane or something), we can reuse that logic for single-surface volumes.
For two-surface comparisons, we may need to implement a new routine. This could involve resampling one surface to the other if resolutions differ, ensuring alignment. If both are from WebODM tasks of the same area, likely they have the same resolution and alignment (especially if using the same orthophoto resolution and bounding box – but if not, we’d align via georeference).
The calculations themselves (subtracting rasters within polygon) are straightforward grid math. The challenge is efficient implementation if rasters are large; but focusing on the polygon ROI limits the data we need to process.
We must also handle units (e.g., ensure volumes are in cubic meters or cubic feet based on user preference). Propeller allows switching units easily
help.propelleraero.com
; in our backend, we can store everything in a standard unit (say metric) and convert on display if needed.
Storing Results: The Measurement table should store the numeric results as mentioned. Additionally, we might store a snapshot reference of which surfaces were used. For example, if a user compares Survey 1 vs Survey 2, the measurement is inherently tied to those specific surveys. If later another survey is added, that measurement won’t automatically update (it would still compare the original two). This is fine, but it’s something to document for users. Optionally, we could have a feature where a measurement polygon can be reused for multiple comparisons – but that complicates the model (Propeller handles that by letting you change the surfaces in a saved measurement and recalculating, or by using a template that auto-chooses the latest surveys).
Example: Suppose a project has an active design and monthly surveys. A user draws a polygon around a building pad and creates a “Cut/Fill to Design” measurement for the January survey. The system compares January’s DSM to the design in that polygon and finds, say, 1000 m³ of fill needed (area is below design grade) and 200 m³ of cut (some spots above design). These values are stored. Next month, after some earthmoving, the user can create another measurement on the February survey with the same polygon (perhaps the UI lets you copy the polygon forward) – this would create a new Measurement record (or update the previous one if reusing) that now shows maybe 500 m³ fill, 100 m³ cut. Both measurements remain in the database, giving a progress record. In Propeller’s terms, this is “Earthworks Progress” tracking between surveys
help.propelleraero.com
.
Additional Considerations
While the primary request is about backend data model improvements, a few additional points are worth noting (even if UI is to be handled later), as they influence the backend design:
Permissions and Collaboration: With persistent project data (multiple surveys, designs, measurements), consider how multiple users might collaborate. WebODM already has a user model and maybe sharing of projects. Measurements being stored means one user’s measurements could be visible to others with access. The model might need fields for who created a measurement or whether it’s shared or private. Propeller emphasizes collaboration – “give everyone on your team instant visibility into the status of a worksite”
sourceforge.net
 – so enabling shared data within a project is valuable.
Versioning: If a design surface is updated (e.g., the engineers release a new revision of the design mid-project), how to handle it? We could either create a new Design entry (preferred, so old measurements tied to the old design remain valid), or replace the existing design. Probably better to allow multiple designs and let the user choose which to compare against.
Data Volume and Performance: Storing many surveys (each with potentially large rasters) and performing comparisons can be heavy. Caching of computed diff results or limiting polygon sizes might be needed. However, since this is all on the backend, we can optimize with proper libraries. For example, use low-res versions for quick previews and full-res for final numbers if needed.
Coordinate Reference Systems: Ensure that all surveys and designs within a project share a common CRS (coordinate system) or are transformed accordingly. Propeller likely assumes all data for a site is in the same grid (e.g., a local site coordinate or a state plane coordinate) for apples-to-apples comparison. WebODM might output WGS84 by default; if so, converting to a projected metric system (like UTM) will be important for accurate area/volume calculations (since working in degrees is not suitable for measuring meters).
Integration with WebODM processing: When a new Survey (task) finishes processing, the system could automatically generate certain measurements or analysis. For instance, if a design is present and marked active, the backend could auto-calc a full-site cut/fill comparison for that new survey vs the design, and store it as a report or measurement. This would mimic Propeller’s ability to quickly show how much earthwork remains by comparing the latest survey to the design.
UI Deferred: While we are not focusing on UI, it’s good to envision how these backend changes surface:
The Dashboard might list surveys under each project (with dates), and designs available.
A user might click a survey to view its map, then toggle on a design overlay or a previous survey for comparison.
There could be a list of saved measurements in a project (each with name/type and maybe last computed values).
These details reassure that the data model will support the necessary queries and associations.
Conclusion
By introducing Surveys, Designs, and Measurement models into WebODM’s backend, we can transform WebODM into a more powerful project management tool akin to Propeller Aero. Projects will contain rich data: multiple survey outputs over time, reference design surfaces, and persistent measurements/analytics. This lays the groundwork for features like progress tracking, cut/fill volume analysis, and collaborative site measurement, all within an open-source platform. In summary, the key steps are to extend the database schema (adding the new tables and relationships) and to implement backend logic for surface comparisons and measurement calculations. These changes focus on the server side (data and computations), which can later be complemented by UI enhancements. The end result will be a WebODM that not only processes drone imagery, but also manages and compares survey data in a project context – providing functionality much closer to Propeller’s “map, measure, manage” philosophy
propelleraero.com
help.propelleraero.com
. Sources:
WebODM Documentation – Projects and tasks in WebODM
edis.ifas.ufl.edu
.
Propeller Aero Help Center – Surface Comparisons and Volume Measurements (Propeller’s approach to comparing surveys and designs, and measurement tools)
help.propelleraero.com
help.propelleraero.com
.
Propeller Aero Blog – Introducing Design-to-Design Comparison (overview of Propeller’s comparison toolset for surveys and designs)
propelleraero.com
propelleraero.com
.
Propeller Aero Blog – 3 Ways to Leverage Earthwork Designs and Surveys... (importance of design/survey comparisons for project management)
propelleraero.com
help.propelleraero.com
.
Citations
AE593/AE593: WebODM: An Open-Source Alternative to Commercial Image Stitching Software for Uncrewed Aerial Systems

https://edis.ifas.ufl.edu/publication/AE593

Swipe Compare Layers - WebODM Lightning

https://docs.webodm.net/how-to/swipe-compare-layers/

Surface Comparisons and Volume Measurements in Propeller – Propeller Aero

https://help.propelleraero.com/hc/en-us/articles/19384053844631-Surface-Comparisons-and-Volume-Measurements-in-Propeller

Introducing Design-to-Design Comparison with Propeller

https://www.propelleraero.com/blog/introducing-design-to-design-comparison-manage-your-projects-with-ease-from-start-to-finish/

Surface Comparisons and Volume Measurements in Propeller – Propeller Aero

https://help.propelleraero.com/hc/en-us/articles/19384053844631-Surface-Comparisons-and-Volume-Measurements-in-Propeller

Surface Comparisons and Volume Measurements in Propeller – Propeller Aero

https://help.propelleraero.com/hc/en-us/articles/19384053844631-Surface-Comparisons-and-Volume-Measurements-in-Propeller

Introducing Design-to-Design Comparison with Propeller

https://www.propelleraero.com/blog/introducing-design-to-design-comparison-manage-your-projects-with-ease-from-start-to-finish/

Surface Comparisons and Volume Measurements in Propeller – Propeller Aero

https://help.propelleraero.com/hc/en-us/articles/19384053844631-Surface-Comparisons-and-Volume-Measurements-in-Propeller

Surface Comparisons and Volume Measurements in Propeller – Propeller Aero

https://help.propelleraero.com/hc/en-us/articles/19384053844631-Surface-Comparisons-and-Volume-Measurements-in-Propeller

Surface Comparisons and Volume Measurements in Propeller – Propeller Aero

https://help.propelleraero.com/hc/en-us/articles/19384053844631-Surface-Comparisons-and-Volume-Measurements-in-Propeller

Surface Comparisons and Volume Measurements in Propeller – Propeller Aero

https://help.propelleraero.com/hc/en-us/articles/19384053844631-Surface-Comparisons-and-Volume-Measurements-in-Propeller

Surface Comparisons and Volume Measurements in Propeller – Propeller Aero

https://help.propelleraero.com/hc/en-us/articles/19384053844631-Surface-Comparisons-and-Volume-Measurements-in-Propeller

Propeller vs. Virtual Surveyor Comparison

https://sourceforge.net/software/compare/Propeller-Aero-vs-Virtual-Surveyor/

3 ways to leverage earthwork project designs and surveys

https://www.propelleraero.com/blog/3-ways-to-leverage-earthwork-designs-and-surveys-for-more-effective-project-management/

Surface Comparisons and Volume Measurements in Propeller – Propeller Aero

https://help.propelleraero.com/hc/en-us/articles/19384053844631-Surface-Comparisons-and-Volume-Measurements-in-Propeller

3 ways to leverage earthwork project designs and surveys

https://www.propelleraero.com/blog/3-ways-to-leverage-earthwork-designs-and-surveys-for-more-effective-project-management/
All Sources
edis.ifas.ufl

docs.webodm

help.propelleraero

propelleraero

sourceforge