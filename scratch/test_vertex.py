import os
from vertexai.generative_models import GenerativeModel
import vertexai

project_id = os.environ.get('GOOGLE_CLOUD_PROJECT', 'jyeng-ai')
vertexai.init(project=project_id, location='us-central1')

model = GenerativeModel("gemini-1.5-flash")
response = model.generate_content("Hello")
print(response.text)
