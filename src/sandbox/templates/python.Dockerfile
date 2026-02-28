FROM python:3.11-slim
WORKDIR /sandbox

# Installation des dépendances Python
RUN pip install --no-cache-dir \
    requests \
    pandas \
    python-dateutil \
    pypdf \
    reportlab \
    pdfrw

# Le script et les helpers seront copiés au runtime
COPY script.py .
COPY notion_helpers.py .
CMD ["python", "script.py"]
